/* Chapter 13, Data races on GPUs: catalogue of race kinds with timelines, lost-update model,
   recorded counter and block-reverse runs, a shadow-memory detector, four static-analysis labs,
   tool and pattern tables, a labelled kernel, and a live WebGPU race. */
{
const {$, esc, nf, safe, RM, seg, rec, recMeta, gpu, bars, store, lang, pl: plu} = G;
const RU = lang === 'ru';
const L = (en, ru) => RU ? ru : en;

/* ---------- catalogue ---------- */
const Z = [
 {n: L('Missing barrier', 'Нет барьера'), w: L('shared memory · within a block', 'разделяемая память · внутри блока'),
  code: [['__shared__ float s[256];', ''], ['int t = threadIdx.x;', ''], ['s[t] = in[blockIdx.x * 256 + t];', 'a'], [L('// __syncthreads() needed here', '// здесь нужен __syncthreads()'), 's'], ['out[i] = s[255 - t];', 'a']],
  act: [L('thread 3 · warp 0', 'поток 3 · варп 0'), L('thread 252 · warp 7', 'поток 252 · варп 7')],
  ev: [{a: 0, t: .1, k: 'w', l: 's[3] = …'}, {a: 0, t: .34, k: 'r', l: L('reads s[252]', 'читает s[252]'), c: 1}, {a: 1, t: .64, k: 'w', l: 's[252] = …', c: 1}, {a: 1, t: .88, k: 'r', l: L('reads s[3]', 'читает s[3]')}], cf: [[1, 2]], sy: {t: .5, l: L('__syncthreads() needed', 'нужен __syncthreads()')},
  e: L('Warp 7 reached its store later than warp 0 reached its load, so thread 3 read the old value of s[252]. With another warp order the answer is right, which is why tests that compare outputs often miss this race. The recorded run below shows it on a real GPU.',
       'Варп 7 дошёл до записи позже, чем варп 0 до чтения, и поток 3 прочитал старое значение s[252]. При другом порядке варпов ответ верный, поэтому тесты, сравнивающие результат, часто эту гонку пропускают. Записанный прогон ниже показывает её на настоящей видеокарте.'),
  fx: L('s[t] = in[blockIdx.x * 256 + t];\n__syncthreads();   // everyone has written\nout[i] = s[255 - t];', 's[t] = in[blockIdx.x * 256 + t];\n__syncthreads();   // все записали\nout[i] = s[255 - t];'),
  who: [['racecheck', 1], ['BARRACUDA', 1], [L('GPUVerify, statically', 'GPUVerify, статически'), 1], [L('iGUARD: global memory only', 'iGUARD: только глобальная память'), 0]]},
 {n: L('Lost update', 'Потерянное обновление'), w: L('global memory · between blocks', 'глобальная память · между блоками'),
  code: [['int mode = cfg[0];', ''], [L('hist[mode] += 1;      // load, add, store', 'hist[mode] += 1;      // чтение, сложение, запись'), 'a']],
  act: [L('thread 5 · block 0', 'поток 5 · блок 0'), L('thread 5 · block 1', 'поток 5 · блок 1')],
  ev: [{a: 0, t: .12, k: 'r', l: L('reads 7', 'читает 7'), c: 1}, {a: 1, t: .3, k: 'r', l: L('reads 7', 'читает 7'), c: 1}, {a: 0, t: .55, k: 'w', l: L('writes 8', 'пишет 8'), c: 1}, {a: 1, t: .78, k: 'w', l: L('writes 8', 'пишет 8'), c: 1}], cf: [[0, 3], [1, 2], [2, 3]],
  e: L('Both blocks read 7 and both wrote 8, so one increment is gone. Between blocks there is no barrier and no order. Inside a warp it is worse still, as the model further down shows.',
       'Оба блока прочитали 7 и оба записали 8, и одно прибавление пропало. Между блоками нет ни барьера, ни порядка. Внутри варпа ещё хуже, это показывает модель ниже.'),
  fx: L('atomicAdd(&hist[mode], 1);\n// or: per-block counters in shared memory,\n// one atomicAdd per block at the end', 'atomicAdd(&hist[mode], 1);\n// или: счётчики блока в разделяемой памяти\n// и один atomicAdd на блок в конце'),
  who: [['iGUARD', 1], ['BARRACUDA', 1], ['HiRace', 1], [L('racecheck: shared memory only', 'racecheck: только разделяемая память'), 0]]},
 {n: L('Async copy not awaited', 'Не дождались копирования'), w: L('shared memory · asynchronous copies, Ampere and later', 'разделяемая память · асинхронное копирование, Ampere и новее'),
  code: [['__shared__ float tile[256];', ''], [L('// the copy runs on its own: cp.async or TMA', '// копирование идёт само по себе: cp.async или TMA'), 'c'], ['cuda::memcpy_async(block, tile, src, sizeof(tile), bar);', 'a'], [L('// forgotten: bar.arrive_and_wait();', '// забыли: bar.arrive_and_wait();'), 's'], ['float v = tile[t];', 'a']],
  act: [L('copy engine', 'копирующий движок'), L('thread 3', 'поток 3')],
  ev: [{a: 0, t: .1, k: 'w', l: L('copy started', 'копирование начато')}, {a: 1, t: .35, k: 'r', l: L('reads tile[3]', 'читает tile[3]'), c: 1}, {a: 0, t: .72, k: 'w', l: L('tile[3] written', 'tile[3] записан'), c: 1}], cf: [[1, 2]], sy: {t: .53, l: L('wait for the copy needed', 'нужно дождаться копирования')},
  e: L('An asynchronous copy writes shared memory without the threads taking part, and program order does not tie it to them. Until a thread has waited on the copy barrier (or cp.async.wait_group), the data may not be there yet. The faster the hardware copies, the rarer this shows in tests.',
       'Асинхронное копирование пишет в разделяемую память без участия потоков, и порядок программы его с ними не связывает. Пока поток не дождался барьера копирования (или cp.async.wait_group), данных может ещё не быть. Чем быстрее железо копирует, тем реже это видно в тестах.'),
  fx: L('cuda::memcpy_async(block, tile, src, sizeof(tile), bar);\nbar.arrive_and_wait();   // copy complete\nfloat v = tile[t];', 'cuda::memcpy_async(block, tile, src, sizeof(tile), bar);\nbar.arrive_and_wait();   // копирование завершено\nfloat v = tile[t];'),
  who: [[L('detectors that model asynchronous copies', 'детекторы, моделирующие асинхронное копирование'), 2], [L('output tests: rarely', 'тесты по результату: редко'), 0]]},
 {n: L('Inside a warp', 'Внутри варпа'), w: L('shared memory · inside a warp, since Volta', 'разделяемая память · внутри варпа, с Volta'),
  code: [['s[lane] = v;', 'a'], [L('// before Volta a warp ran in lockstep; not any more', '// до Volta варп шёл шаг в шаг; теперь нет'), 'c'], ['v += s[lane ^ 1];', 'a']],
  act: [L('lane 0 · warp 2', 'дорожка 0 · варп 2'), L('lane 1 · warp 2', 'дорожка 1 · варп 2')],
  ev: [{a: 0, t: .12, k: 'w', l: 's[0] = v'}, {a: 0, t: .34, k: 'r', l: L('reads s[1]', 'читает s[1]'), c: 1}, {a: 1, t: .62, k: 'w', l: 's[1] = v', c: 1}, {a: 1, t: .86, k: 'r', l: L('reads s[0]', 'читает s[0]')}], cf: [[1, 2]], sy: {t: .48, l: L('__syncwarp() needed', 'нужен __syncwarp()')},
  e: L('Since Volta every thread has its own program counter, and the threads of a warp may drift apart even without a branch (chapter 2). Code that counts on the warp moving together is no longer correct, although it usually still works.',
       'С Volta у каждого потока свой счётчик команд, и потоки варпа могут разойтись даже без ветвления (глава 2). Код, который рассчитывает, что варп идёт вместе, больше не корректен, хотя обычно всё ещё работает.'),
  fx: L('s[lane] = v;\n__syncwarp();\nv += s[lane ^ 1];\n// or with no memory at all:\nv += __shfl_xor_sync(0xffffffff, v, 1);', 's[lane] = v;\n__syncwarp();\nv += s[lane ^ 1];\n// или вовсе без памяти:\nv += __shfl_xor_sync(0xffffffff, v, 1);'),
  who: [[L('iGUARD: models independent scheduling', 'iGUARD: моделирует независимое планирование'), 1], [L('detectors that assume lockstep warps', 'детекторы, считающие варп шагом в шаг'), 0]]},
 {n: L('Scope too narrow', 'Узкая область видимости'), w: L('global memory · between blocks', 'глобальная память · между блоками'),
  code: [['// flag: cuda::atomic_ref<int, cuda::thread_scope_block>', 'c'], [L('// block 0:', '// блок 0:'), 'c'], ['data[0] = 42;', 'a'], ['flag.store(1, cuda::memory_order_release);', 's'], [L('// block 1:', '// блок 1:'), 'c'], ['while (flag.load(cuda::memory_order_acquire) == 0) {}', 's'], ['x = data[0];', 'a']],
  act: [L('block 0', 'блок 0'), L('block 1', 'блок 1')],
  ev: [{a: 0, t: .12, k: 'w', l: 'data[0] = 42', c: 1}, {a: 0, t: .34, k: 'at', l: L('release · block', 'release · блок')}, {a: 1, t: .6, k: 'at', l: L('acquire · block', 'acquire · блок')}, {a: 1, t: .84, k: 'r', l: L('reads data[0]', 'читает data[0]'), c: 1}], cf: [[0, 3]], sy: {t: .47, l: L('block scope does not link blocks', 'область «блок» не связывает блоки')},
  e: L('Release and acquire are there, but with block scope. For threads of different blocks they order nothing, and block 1 may see the flag together with stale data. This is a scope race, a kind a CPU does not have.',
       'Release и acquire на месте, но с областью «блок». Для потоков разных блоков они ничего не упорядочивают, и блок 1 может увидеть флаг вместе со старыми данными. Это гонка области видимости, такого вида на процессоре нет.'),
  fx: L('// scope: the whole GPU\ncuda::atomic_ref<int, cuda::thread_scope_device> flag(f);\nflag.store(1, cuda::memory_order_release);', '// область: вся видеокарта\ncuda::atomic_ref<int, cuda::thread_scope_device> flag(f);\nflag.store(1, cuda::memory_order_release);'),
  who: [['iGUARD', 1], [L('ScoRD, in hardware', 'ScoRD, аппаратно'), 1], ['racecheck', 0]]},
 {n: L('Atomic vs plain store', 'Атомарная и обычная запись'), w: L('global memory · mixed access', 'глобальная память · смешанный доступ'),
  code: [[L('atomicAdd(&sum[k], v);        // threads t > 0', 'atomicAdd(&sum[k], v);        // потоки t > 0'), 'a'], [L('if (t == 0) sum[k] = 0;      // plain store', 'if (t == 0) sum[k] = 0;      // обычная запись'), 'a']],
  act: [L('thread 7', 'поток 7'), L('thread 0', 'поток 0')],
  ev: [{a: 0, t: .22, k: 'at', l: 'atomicAdd', c: 1}, {a: 1, t: .5, k: 'w', l: 'sum[k] = 0', c: 1}, {a: 0, t: .78, k: 'at', l: 'atomicAdd'}], cf: [[0, 1], [1, 2]],
  e: L('Atomicity protects an atomic only from other atomics. A plain store to the same address is a race. The reset may wipe out some increments or come after them. An analysis that does not treat atomics as writes gets this wrong.',
       'Атомарность защищает атомарную операцию только от других атомарных операций. Обычная запись в тот же адрес — гонка. Сброс может стереть часть прибавлений или прийти после них. Анализ, который не считает атомарные операции записями, здесь ошибётся.'),
  fx: L('if (t == 0) atomicExch(&sum[k], 0);\n__syncthreads();          // reset first, then add\natomicAdd(&sum[k], v);', 'if (t == 0) atomicExch(&sum[k], 0);\n__syncthreads();          // сначала сброс, потом сложение\natomicAdd(&sum[k], v);'),
  who: [['iGUARD', 1], ['BARRACUDA', 1]]},
 {n: L('Streams and host', 'Потоки команд и хост'), w: L('device memory · between API operations', 'память видеокарты · между операциями API'),
  code: [[L('kernel<<<g, b, 0, s1>>>(d_buf);    // writes d_buf', 'kernel<<<g, b, 0, s1>>>(d_buf);    // пишет d_buf'), 'a'], ['cudaMemcpyAsync(h, d_buf, n, cudaMemcpyDeviceToHost, s2);', 'a']],
  act: [L('stream s1', 'поток команд s1'), L('stream s2', 'поток команд s2')],
  ev: [{a: 0, t: .14, k: 'w', l: L('kernel writes d_buf', 'ядро пишет d_buf'), c: 1}, {a: 1, t: .46, k: 'r', l: L('copy reads d_buf', 'копирование читает d_buf'), c: 1}], cf: [[0, 1]], sy: {t: .3, l: L('event s1 → s2 needed', 'нужно событие s1 → s2')},
  e: L('Different CUDA streams are not ordered with each other, so the copy may start while the kernel is still writing. This race is between API operations rather than inside a kernel, so kernel race detectors do not see it. Chapter 10 is about streams.',
       'Разные потоки команд друг с другом не упорядочены, поэтому копирование может начаться, пока ядро ещё пишет. Эта гонка возникает между операциями API, а не внутри ядра, поэтому детекторы гонок в ядрах её не видят. Потокам команд посвящена глава 10.'),
  fx: 'cudaEventRecord(done, s1);\ncudaStreamWaitEvent(s2, done);\ncudaMemcpyAsync(h, d_buf, n, cudaMemcpyDeviceToHost, s2);',
  who: [[L('kernel race detectors', 'детекторы гонок в ядрах'), 0], [L('an Nsight Systems timeline shows the overlap', 'трасса Nsight Systems покажет перекрытие'), 1], [L('CUDA Graphs: dependencies are explicit', 'CUDA Graphs: зависимости явные'), 1]]},
 {n: L('Barrier in a branch', 'Барьер в ветке'), w: L('synchronisation · not a race, but next to one', 'синхронизация · не гонка, но рядом'),
  code: [['if (t < 128) {', ''], ['  s[t] = f(t);', ''], [L('  __syncthreads();      // only half the block gets here', '  __syncthreads();      // сюда доходит полблока'), 'a'], ['}', ''], ['use(s[255 - t]);', '']],
  act: [L('thread 3', 'поток 3'), L('thread 200', 'поток 200')],
  ev: [{a: 0, t: .14, k: 'w', l: 's[3] = …'}, {a: 0, t: .45, k: 'bar', l: L('waits at the barrier', 'ждёт на барьере'), c: 1}, {a: 1, t: .45, k: 'r', l: L('skips the barrier', 'минует барьер'), c: 1}], cf: [[1, 2]],
  e: L('The barrier sits in a branch that only part of the block enters. The behaviour is undefined: a hang, or a barrier that fires in the wrong place, and a real race can appear next to it.',
       'Барьер стоит в ветке, куда заходит лишь часть блока. Поведение не определено: зависание или барьер, сработавший не там, и рядом может появиться настоящая гонка.'),
  fx: L('if (t < 128) s[t] = f(t);\n__syncthreads();          // barrier outside the branch\nuse(s[255 - t]);', 'if (t < 128) s[t] = f(t);\n__syncthreads();          // барьер вне ветки\nuse(s[255 - t]);'),
  who: [['compute-sanitizer synccheck', 1], [L('GPUVerify: barrier divergence', 'GPUVerify: расхождение на барьере'), 1]]}];
const ZS = {i: 0};
function drawZoo() {
  const z = Z[ZS.i];
  $('zW').textContent = z.w;
  $('zC').innerHTML = z.code.map(c => `<div class="${c[1]}">${esc(c[0])}</div>`).join('');
  $('zX').textContent = z.fx; $('zE').textContent = z.e;
  $('zY').innerHTML = z.who.map(w => `<span class="${w[1] === 2 ? 'q' : w[1] ? 'y' : 'n'}">${esc(w[0])}</span>`).join('');
  drawTL();
}
function drawTL() {
  const z = Z[ZS.i], s = $('zS'), W = s.clientWidth, H = s.clientHeight; if (!W || !H) return;
  const nar = W < 520, ml = nar ? 16 : 150, mr = 24, pw = W - ml - mr, X = t => ml + t * pw, Y = a => (nar ? 70 : 64) + a * (nar ? 82 : 86);
  let g = '';
  z.act.forEach((a, i) => {
    g += `<line x1="${ml}" x2="${W - mr}" y1="${Y(i)}" y2="${Y(i)}" stroke="var(--ln)" stroke-width="2"/>`;
    g += nar ? `<text class="ax" x="${ml}" y="${Y(i) - 36}">${esc(a)}</text>` : `<text x="${ml - 12}" y="${Y(i) + 4}" text-anchor="end">${esc(a)}</text>`;
  });
  if (z.sy) { const x = X(z.sy.t); g += `<line x1="${x}" x2="${x}" y1="${Y(0) - 26}" y2="${Y(z.act.length - 1) + 22}" stroke="var(--te)" stroke-width="2" stroke-dasharray="6 5"/><text x="${Math.min(Math.max(x, ml + 90), W - mr - 90)}" y="${Y(z.act.length - 1) + 40}" text-anchor="middle" style="fill:var(--te);font-size:13px;font-weight:600">${esc(z.sy.l)}</text>`; }
  (z.cf || []).forEach(([p, q]) => { const A = z.ev[p], B = z.ev[q]; g += `<line x1="${X(A.t)}" y1="${Y(A.a)}" x2="${X(B.t)}" y2="${Y(B.a)}" stroke="var(--cu)" stroke-width="2" stroke-dasharray="4 3"/>`; });
  const lastL = {}; // right edge of the previous label on each row: a label that would overlap it goes below the line
  z.ev.forEach(e => {
    const x = X(e.t), y = Y(e.a), c = e.c ? 'var(--cu)' : 'var(--ink)';
    g += e.k === 'w' ? `<circle cx="${x}" cy="${y}" r="8" fill="${c}"/>` : e.k === 'r' ? `<circle cx="${x}" cy="${y}" r="7" fill="var(--s2)" stroke="${c}" stroke-width="3"/>` : e.k === 'at' ? `<rect x="${x - 7}" y="${y - 7}" width="14" height="14" transform="rotate(45 ${x} ${y})" fill="${c}"/>` : `<rect x="${x - 4}" y="${y - 12}" width="8" height="24" fill="${c}"/>`;
    const lx = Math.min(Math.max(x, ml + 48), W - mr - 48), hw = String(e.l).length * 3.7;
    const below = lastL[e.a] !== undefined && lx - hw < lastL[e.a] + 6;
    lastL[e.a] = below ? -1e9 : lx + hw;
    g += `<text x="${lx}" y="${below ? y + 26 : y - 16}" text-anchor="middle" style="font-size:13px;fill:${c};paint-order:stroke;stroke:var(--s2);stroke-width:4px">${esc(e.l)}</text>`;
  });
  const leg = L('time →   ● write   ○ read   ◆ atomic', 'время →   ● запись   ○ чтение   ◆ атомарная операция').split('   ');
  // the legend takes two lines when one does not fit
  g += leg.join('   ').length * 7.9 > W - mr ? `<text class="ax" x="${W - mr}" y="${H - 24}" text-anchor="end">${leg.slice(0, 2).join('   ')}</text><text class="ax" x="${W - mr}" y="${H - 6}" text-anchor="end">${leg.slice(2).join('   ')}</text>`
    : `<text class="ax" x="${W - mr}" y="${H - 6}" text-anchor="end">${leg.join('   ')}</text>`;
  s.innerHTML = g;
}
seg($('zT'), Z.map(z => esc(z.n)), 0, i => { ZS.i = i; drawZoo(); });
new ResizeObserver(() => safe(drawTL)).observe($('zF'));
safe(drawZoo);

/* ---------- recorded: counter and reverse ---------- */
const NREV = 2048 * 256;  // elements in the reverse experiment: NB * 256 in races.cu
safe(() => {
  const c = rec('13-races_races', 'counter'), r = rec('13-races_races', 'reverse'), meta = recMeta('13-races_races');
  if (!c || !r) return;
  const pl = c.filter(x => x.variant === 'plain'), at = c.filter(x => x.variant === 'atomic'), T = pl[0].threads;
  const mn = Math.min(...pl.map(x => x.result)), mx = Math.max(...pl.map(x => x.result));
  const atOK = at.every(x => x.result === x.threads);
  $('pK').innerHTML = [[`${nf(mn)}–${nf(mx)}`, L('plain +=, five runs', 'обычный +=, пять прогонов')], [nf(at[0].result), atOK ? L('atomicAdd, every run', 'atomicAdd, каждый прогон') : 'atomicAdd'], [nf(100 - mx / T * 100, 3) + '%', L('of increments lost, at least', 'прибавлений потеряно, не меньше')]].map(a => `<div><b>${a[0]}</b>${a[1]}</div>`).join('');
  const dev = esc(meta.device), tg = `<span class="tag rec">${G.t('recorded')}</span>`;
  $('rCL').innerHTML = `${tg} ${L('Final counter value, log scale', 'Итоговое значение счётчика, логарифмическая шкала')} · ${dev}`;
  bars($('rCB'), c.map(x => ({label: `${x.variant === 'plain' ? '+=' : 'atomicAdd'} · ${x.run}`, value: Math.log10(x.result + 1), cls: x.variant === 'atomic' ? 'lo' : '', text: nf(x.result)})), Math.log10(T + 1));
  $('rCT').textContent = L(`${nf(T)} ${plu(T, 'thread', 'threads')} each added one. With += the counter ended between ${nf(mn)} and ${nf(mx)}. With atomicAdd it was exact ${atOK ? 'in every run' : ''}.`,
    `${nf(T)} ${plu(T, 'поток прибавил', 'потока прибавили', 'потоков прибавили')} по единице. С += счётчик закончил между ${nf(mn)} и ${nf(mx)}. С atomicAdd он точен${atOK ? ' в каждом прогоне' : ''}.`);
  const nb = r.filter(x => x.variant === 'no_barrier'), avg = nb.reduce((a, x) => a + x.wrong_elements, 0) / nb.length, wb = r.filter(x => x.variant === 'with_barrier');
  $('rRL').innerHTML = `${tg} ${L(`Wrong elements of ${nf(NREV)} after the reverse`, `Неверных элементов из ${nf(NREV)} после разворота`)}`;
  bars($('rRB'), r.map(x => ({label: `${x.variant === 'no_barrier' ? L('no barrier', 'без барьера') : L('barrier', 'с барьером')} · ${x.run}`, value: x.wrong_elements, cls: x.variant === 'with_barrier' ? 'lo' : '', text: nf(x.wrong_elements)})), NREV);
  $('rRT').textContent = L(`Without the barrier about ${nf(avg / NREV * 100, 0)}% of elements came out wrong, and the count changed from run to run. With the barrier, ${nf(Math.max(...wb.map(x => x.wrong_elements)))} were wrong in every run. Bars are scaled to all ${nf(NREV)} elements.`,
    `Без барьера неверными оказались около ${nf(avg / NREV * 100, 0)}% элементов, и их число менялось от прогона к прогону. С барьером неверных было ${nf(Math.max(...wb.map(x => x.wrong_elements)))} в каждом прогоне. Длина полосы — доля от всех ${nf(NREV)} элементов.`);
});

/* ---------- lost updates model ---------- */
const LM = {m: 0};
let ls = 11; const lr = () => (ls = ls * 16807 % 2147483647) / 2147483647;
function simOnce(T, mode) {
  if (mode) return T;
  const W = Math.ceil(T / 32), step = new Array(W).fill(0), reg = new Array(W).fill(0); let c = 0, left = W * 3;
  while (left) {
    let w = Math.floor(lr() * W); while (step[w] >= 3) w = (w + 1) % W;
    if (step[w] === 0) reg[w] = c; else if (step[w] === 1) reg[w] += 1; else c = reg[w];
    step[w]++; left--;
  }
  return c;
}
function drawLost() {
  const T = +$('lN').value; $('lNv').textContent = nf(T);
  const runs = Array.from({length: 300}, () => simOnce(T, LM.m)), mn = Math.min(...runs), mx = Math.max(...runs), av = runs.reduce((a, b) => a + b, 0) / runs.length;
  $('lL').innerHTML = `<span class="tag mod">${G.t('model')}</span> ${L(`Final value over 300 runs; expected ${nf(T)}`, `Итоговое значение за 300 прогонов; ожидалось ${nf(T)}`)}`;
  $('lK').innerHTML = [[nf(av, 1), L('on average', 'в среднем')], [mn === mx ? nf(mn) : `${nf(mn)}–${nf(mx)}`, L('range', 'разброс')], [nf(av / T * 100, 1) + '%', L('of increments arrived', 'прибавлений дошло')]].map(a => `<div><b>${a[0]}</b>${a[1]}</div>`).join('');
  $('lT').textContent = LM.m ? L('Every increment arrives, and the result does not depend on the order.', 'Доходит каждое прибавление, и результат не зависит от порядка.')
    : L(`${nf(T / 32)} ${plu(T / 32, 'warp', 'warps')}, so at most ${nf(T / 32)} even in the luckiest order: each warp adds one for 32 threads.`, `${nf(T / 32)} ${plu(T / 32, 'варп', 'варпа', 'варпов')}, поэтому даже в самом удачном порядке не больше ${nf(T / 32)}: каждый варп прибавляет одну единицу за 32 потока.`);
  const s = $('lG'), W = s.clientWidth, H = s.clientHeight; if (!W || !H) return;
  const lo = mn, hi = mx, span = hi - lo + 1, nb = Math.min(span, 48), bw = span / nb, bins = new Array(nb).fill(0);
  runs.forEach(v => bins[Math.min(nb - 1, Math.floor((v - lo) / bw))]++);
  const ml = 16, mr = 16, mt = 22, mb = 30, pw = W - ml - mr, ph = H - mt - mb, bmx = Math.max(...bins), cw = pw / nb, bwid = Math.min(cw - 2, 60), off = (cw - bwid) / 2;
  let g = '';
  bins.forEach((b, i) => {
    if (!b) return; const h = b / bmx * ph;
    g += `<rect x="${ml + i * cw + off}" y="${mt + ph - h}" width="${Math.max(1, bwid)}" height="${h}" rx="2" fill="${LM.m ? 'var(--te)' : 'var(--cu)'}"/>`;
    if (nb <= 12) g += `<text class="ax" x="${ml + i * cw + cw / 2}" y="${H - 8}" text-anchor="middle">${Math.round(lo + i * bw)}</text>`;
  });
  g += `<line x1="${ml}" x2="${W - mr}" y1="${mt + ph}" y2="${mt + ph}" stroke="var(--ln)"/>`;
  if (nb > 12) g += `<text class="ax" x="${ml}" y="${H - 8}">${lo}</text><text class="ax" x="${W - mr}" y="${H - 8}" text-anchor="end">${hi}</text>`;
  // on a narrow chart the long title would be cut at the left edge: keep only the number and an arrow
  if (T > hi) g += `<text x="${W - mr}" y="${14}" text-anchor="end" style="font-size:13px;fill:var(--cu);font-weight:600">${W < 460 ? L(`expected ${nf(T)} →`, `ожидалось ${nf(T)} →`) : L(`expected ${nf(T)}: far off the right edge`, `ожидалось ${nf(T)}: далеко за правым краем`)}</text>`;
  s.innerHTML = g;
}
seg($('lM'), ['count += 1', 'atomicAdd(&amp;count, 1)', L('a counter per thread', 'свой счётчик у потока')], 0, i => { LM.m = i; drawLost(); });
$('lN').addEventListener('input', drawLost);
$('lN').addEventListener('input', () => $('lN').setAttribute('aria-valuetext', nf(+$('lN').value)));
new ResizeObserver(() => safe(drawLost)).observe($('lF'));

/* ---------- detector ---------- */
const DP = [
  {n: L('with barrier', 'с барьером'), ops: t => [['W', t], ['B'], ['R', 3 - t]]},
  {n: L('no barrier', 'без барьера'), ops: t => [['W', t], ['R', 3 - t]]},
  {n: L('two threads write s[0]', 'два потока пишут s[0]'), ops: t => [['W', t % 2], ['B'], ['R', t]]}];
const D = {p: 1, seq: [], k: 0, seed: 3, m: 0};
const TH_ = L('thread', 'поток');
function mkSeq() {
  let s = D.seed; const r = () => (s = s * 16807 % 2147483647) / 2147483647;
  const ops = [0, 1, 2, 3].map(DP[D.p].ops), nB = ops[0].filter(o => o[0] === 'B').length, seq = [];
  for (let iv = 0; iv <= nB; iv++) {
    const q = [0, 1, 2, 3].map(t => { const o = []; let b = 0; for (const op of ops[t]) { if (op[0] === 'B') { b++; continue; } if (b === iv) o.push({t, op: op[0], a: op[1]}); } return o; });
    while (q.some(x => x.length)) { let t = Math.floor(r() * 4); while (!q[t].length) t = (t + 1) % 4; seq.push(q[t].shift()); }
    if (iv < nB) seq.push({op: 'B'});
  }
  D.seq = seq; D.k = 0;
}
function drawDet() {
  const sh = [0, 1, 2, 3].map(() => ({v: 0, w: null, r: []})); let iv = 1, races = 0; const st = [];
  D.seq.forEach((e, i) => {
    if (i >= D.k) { st.push(''); return; }
    if (e.op === 'B') { iv++; sh.forEach(c => c.r = []); st.push(''); return; }
    const c = sh[e.a]; let race = '';
    if (e.op === 'W') {
      if (c.w && c.w[0] !== e.t && c.w[1] === iv) race = L(`write–write with thread ${c.w[0]}`, `запись–запись с потоком ${c.w[0]}`);
      else { const o = c.r.find(x => x !== e.t); if (o !== undefined) race = L(`read–write with thread ${o}`, `чтение–запись с потоком ${o}`); }
      c.w = [e.t, iv]; c.v = e.t + 1;
    } else {
      if (c.w && c.w[0] !== e.t && c.w[1] === iv) race = L(`write–read with thread ${c.w[0]}`, `запись–чтение с потоком ${c.w[0]}`);
      if (!c.r.includes(e.t)) c.r.push(e.t);
    }
    if (race) races++; st.push(race);
  });
  const rr = D.seq.map((e, i) => {
    if (i >= D.k || e.op === 'B') return '';
    for (let j = i + 1; j <= i + 2 && j < D.k; j++) { const f = D.seq[j]; if (f.op === 'B') break; if (f.op === 'W' && f.a === e.a && f.t !== e.t) return L(`re-read: thread ${f.t} changed it`, `перечитал: поток ${f.t} изменил`); }
    return '';
  });
  const rcount = rr.filter(Boolean).length, shown = D.m ? rr : st, last = D.k > 0 ? D.seq[D.k - 1] : null;
  $('dL').textContent = L(`Program "${DP[D.p].n}", ${D.m ? 're-read detector' : 'shadow-memory detector'}: ${D.k} of ${D.seq.length} steps done`,
    `Программа «${DP[D.p].n}», ${D.m ? 'детектор с перечитыванием' : 'детектор с теневой памятью'}: выполнено ${D.k} из ${D.seq.length}`);
  $('dE').innerHTML = D.seq.map((e, i) => {
    const cls = (i >= D.k ? ' fut' : '') + (i === D.k - 1 ? ' cur' : '');
    if (e.op === 'B') return `<div class="bar${cls}"><b>${L('all', 'все')}</b><span>__syncthreads(): ${L('new interval', 'новый интервал')}</span><span></span></div>`;
    return `<div class="${shown[i] ? 'race' : ''}${cls}"><b>${TH_} ${e.t}</b><span>${e.op === 'W' ? `s[${e.a}] = ${e.t + 1}` : L(`reads s[${e.a}]`, `читает s[${e.a}]`)}</span>${shown[i] ? `<em>${D.m ? shown[i] : L('race: ', 'гонка: ') + shown[i]}</em>` : '<span></span>'}</div>`;
  }).join('');
  $('dT').innerHTML = sh.map((c, a) => `<tr class="${last && last.op !== 'B' && last.a === a ? 'hit' : ''}"><td>s[${a}]</td><td>${c.v}</td><td>${c.w ? L(`thread ${c.w[0]}, interval ${c.w[1]}`, `поток ${c.w[0]}, интервал ${c.w[1]}`) : '—'}</td><td>${c.r.length ? L('threads ', 'потоки ') + c.r.join(', ') : '—'}</td></tr>`).join('');
  const done = D.k >= D.seq.length;
  $('dC').textContent = !done ? L(`Barrier interval ${iv}. Races found by shadow memory: ${races}${D.m ? `; by re-reading: ${rcount}` : ''}.`, `Барьерный интервал ${iv}. Гонок по теневой памяти: ${races}${D.m ? `; перечитыванием: ${rcount}` : ''}.`)
    : D.m ? L(`Re-reading found ${rcount}, and shadow memory finds ${races} on the same order. A thread re-reads the address two steps later and notices only a write inside that window. Press "Re-run in a new thread order" to see that the result depends on the order. In exchange, no shadow memory is needed.`,
              `Перечитывание нашло ${rcount}, а теневая память на том же порядке находит ${races}. Поток перечитывает адрес двумя шагами позже и замечает только запись внутри этого окна. Нажмите «Новый порядок потоков», и вы увидите, что результат зависит от порядка. Зато теневая память не нужна.`)
    : races ? L(`Races found: ${races}. Shadow memory finds them in every thread order, because it compares intervals rather than values. Press "Re-run in a new thread order" to check.`, `Найдено гонок: ${races}. Теневая память находит их при любом порядке потоков, потому что сравнивает интервалы, а не значения. Нажмите «Новый порядок потоков», чтобы проверить.`)
    : L('No race. Every read of another thread\'s cell is separated from its write by a barrier, so no order makes the detector raise an alarm.', 'Гонки нет. Каждое чтение чужой ячейки отделено от записи барьером, и ни один порядок не заставит детектор поднять тревогу.');
}
$('dTL').textContent = L('Shadow memory of the shared array s[4]', 'Теневая память разделяемого массива s[4]');
$('dTH').innerHTML = L(['address', 'value', 'last write', 'reads in interval'], ['адрес', 'значение', 'последняя запись', 'чтения в интервале']).map(h => `<th>${h}</th>`).join('');
seg($('dM'), [L('shadow memory', 'теневая память'), L('re-read', 'перечитывание')], 0, i => { D.m = i; drawDet(); });
seg($('dP'), DP.map(p => esc(p.n)), D.p, i => { D.p = i; mkSeq(); drawDet(); });
$('dS').textContent = L('Step', 'Шаг'); $('dA').textContent = L('Run to the end', 'До конца'); $('dR').textContent = L('Re-run in a new thread order', 'Новый порядок потоков');
$('dS').addEventListener('click', () => { if (D.k < D.seq.length) D.k++; drawDet(); });
$('dA').addEventListener('click', () => { D.k = D.seq.length; drawDet(); });
$('dR').addEventListener('click', () => { D.seed = (D.seed * 48271) % 2147483647 + 1; mkSeq(); drawDet(); });
mkSeq(); safe(drawDet);
safe(() => {
  const C = [['compute-sanitizer racecheck', 178], ['iGUARD', 159], ['SuperCollider', 5.88]], LG = Math.log10(250);
  bars($('dB'), C.map(c => ({label: c[0], value: Math.log10(c[1]) / LG, cls: c[1] < 10 ? 'lo' : '', text: nf(c[1], c[1] < 10 ? 1 : 0) + '×'})), 1);
});

/* ---------- static analyses ---------- */
const codeHTML = lines => `<div class="cl">${lines.map(c => `<div class="${c[1] || ''}">${esc(c[0])}</div>`).join('')}</div>`;
const VD = (cls, html) => `<div class="vd ${cls}">${html}</div>`;

/* A. two arbitrary threads */
const TV = [
  {n: L('no barrier', 'без барьера'), code: [['s[t] = in[i];', 'a'], ['x = s[(t + 1) % 256];', 'a']], W: t => t, R: t => (t + 1) % 256, same: 1, f: 'W(t) = t        R(t) = (t + 1) mod 256'},
  {n: L('with barrier', 'с барьером'), code: [['s[t] = in[i];', ''], ['__syncthreads();', 's'], ['x = s[(t + 1) % 256];', '']], W: t => t, R: t => (t + 1) % 256, same: 0, f: L('W(t) = t   |  barrier  |   R(t) = (t + 1) mod 256', 'W(t) = t   |  барьер  |   R(t) = (t + 1) mod 256')},
  {n: L('each thread writes s[t / 2]', 'каждый пишет s[t / 2]'), code: [['s[t / 2] = in[i];', 'a']], W: t => t >> 1, R: null, same: 1, f: 'W(t) = ⌊t / 2⌋'},
  {n: L('two branches', 'две ветки'), code: [['if (t < 128) s[t] = in[i];', 'a'], ['else        x = s[t - 128];', 'a']], W: t => t < 128 ? t : null, R: t => t >= 128 ? t - 128 : null, same: 1, f: L('W(t) = t if t < 128      R(t) = t − 128 if t ≥ 128', 'W(t) = t при t < 128      R(t) = t − 128 при t ≥ 128')}];
const TA = {v: 0, i: 1, j: 0, ask: 0};
function confl(v, i, j) {
  if (i === j || !v.same) return '';
  const Wi = v.W(i), Wj = v.W(j), Rj = v.R ? v.R(j) : null, Ri = v.R ? v.R(i) : null;
  if (Wi != null && Wi === Wj) return L(`both write s[${Wi}]`, `оба пишут s[${Wi}]`);
  if (Wi != null && Wi === Rj) return L(`i writes, j reads s[${Wi}]`, `i пишет, j читает s[${Wi}]`);
  if (Wj != null && Wj === Ri) return L(`j writes, i reads s[${Wj}]`, `j пишет, i читает s[${Wj}]`);
  return '';
}
function witness(v) { if (!v.same) return null; for (let i = 0; i < 256; i++) for (let j = 0; j < 256; j++) if (confl(v, i, j)) return [i, j]; return null; }
function rTwo(el) {
  const v = TV[TA.v];
  el.innerHTML = `<div class="aw"><div>
    <p>${L('Millions of threads cannot be checked one by one. GPUVerify takes <b>two arbitrary threads</b> i and j, whose ids are symbols, and asks a solver: are there i ≠ j whose write addresses coincide with each other, or a write with a read, in the same phase? If the solver says no, there is no race for any pair, and so none at all.',
      'Миллионы потоков по одному не проверить. GPUVerify берёт <b>два произвольных потока</b> i и j с символьными номерами и спрашивает SMT-решатель: есть ли i ≠ j, у которых адреса записи совпадают друг с другом или запись совпадает с чтением в одной фазе? Если решатель отвечает «нет», гонки нет ни для одной пары, а значит, нет вовсе.')}</p>
    <div id="aV"></div>${codeHTML(v.code)}
    <div class="sli"><label for="aI">${L('thread i', 'поток i')}</label><input type="range" id="aI" min="0" max="255" value="${TA.i}"><b id="aIv">${TA.i}</b></div>
    <div class="sli"><label for="aJ">${L('thread j', 'поток j')}</label><input type="range" id="aJ" min="0" max="255" value="${TA.j}"><b id="aJv">${TA.j}</b></div>
    <div class="row" style="margin-top:8px"><button class="btn" id="aW">${L('Ask the solver', 'Спросить решатель')}</button></div>
  </div><div id="aR"></div></div>`;
  seg($('aV'), TV.map(t => esc(t.n)), TA.v, i => { TA.v = i; TA.ask = 0; rTwo(el); $('aV').querySelectorAll('.btn')[i].focus(); });
  $('aI').oninput = e => { TA.i = +e.target.value; rTwoR(); };
  $('aJ').oninput = e => { TA.j = +e.target.value; rTwoR(); };
  $('aW').onclick = () => { TA.ask = 1; const w = witness(TV[TA.v]); if (w) { TA.i = w[0]; TA.j = w[1]; $('aI').value = w[0]; $('aJ').value = w[1]; } rTwoR(); };
  rTwoR();
}
function rTwoR() {
  const v = TV[TA.v], wit = witness(v), c = confl(v, TA.i, TA.j);
  $('aIv').textContent = TA.i; $('aJv').textContent = TA.j;
  const acc = t => { const a = [], w = v.W(t), r = v.R ? v.R(t) : null; if (w != null) a.push([L('writes', 'пишет') + ` s[${w}]`, w]); if (r != null) a.push([L('reads', 'читает') + ` s[${r}]`, r]); return a; };
  const hitAddr = c ? (c.match(/s\[(\d+)\]/) || [])[1] : null;
  $('aR').innerHTML = `<div class="lbl">${L('The condition the solver checks (a block of 256 threads)', 'Условие, которое проверяет решатель (блок из 256 потоков)')}</div>
    <div class="fm">${esc(v.f)}\n∃ i ≠ j:  W(i) = W(j)  ∨  W(i) = R(j)${v.same ? '' : L('\naccesses are in different phases: the condition is empty', '\nобращения в разных фазах: условие пусто')}</div>
    <div class="lbl" style="margin-top:12px">${L('Your pair', 'Ваша пара')}</div>
    <div class="tw2">${[['i', TA.i], ['j', TA.j]].map(([n, t]) => `<div><b>${L('thread', 'поток')} ${n} = ${t}</b><div class="acc">${acc(t).map(a => `<span class="${hitAddr != null && String(a[1]) === hitAddr ? 'hit' : ''}">${a[0]}</span>`).join('') || `<span>${L('nothing', 'ничего')}</span>`}</div></div>`).join('')}</div>
    ${VD(c ? 'bad' : 'ok', c ? L(`<b>This pair conflicts:</b> ${c}.`, `<b>Эта пара конфликтует:</b> ${c}.`) : L('<b>This pair does not conflict.</b> But it is one pair of 65,280, and the solver answers for all of them.', '<b>Эта пара не конфликтует.</b> Но это одна пара из 65 280, а решатель отвечает за все.'))}
    ${TA.ask ? VD(wit ? 'bad' : 'ok', wit ? L(`<b>Solver: counterexample</b> i = ${wit[0]}, j = ${wit[1]}. There is a race, and the sliders now show this pair.`, `<b>Решатель: контрпример</b> i = ${wit[0]}, j = ${wit[1]}. Гонка есть, и ползунки показывают эту пару.`) : L('<b>Solver: proved.</b> No pair i ≠ j satisfies the condition: no race under any schedule.', '<b>Решатель: доказано.</b> Ни одна пара i ≠ j не удовлетворяет условию: гонки нет ни при каком порядке.')) : ''}
    <p class="lim">${L('<b>The cost.</b> While the analysis follows two threads, it does not know what the other threads wrote to shared memory and treats those values as arbitrary. If an address depends on such data, false alarms appear. To remove them, the programmer writes invariants at barriers. <b>Used in:</b> GPUVerify, Faial.',
      '<b>Цена.</b> Следя за двумя потоками, анализ не знает, что остальные записали в разделяемую память, и считает эти значения произвольными. Если адрес зависит от таких данных, появляются ложные тревоги. Чтобы их убрать, программист пишет инварианты на барьерах. <b>Где используется:</b> GPUVerify, Faial.')}</p>`;
}

/* B. barrier intervals */
const BI = {a: 1, b: 1};
const BACC = [{c: 's[t] = in[i];', k: 'w', own: 1, d: L('writes its own cell', 'пишет свою ячейку')}, {c: 'x = s[255 - t];', k: 'r', own: 0, d: L('reads another\'s', 'читает чужую')}, {c: 's[t] = 2 * x;', k: 'w', own: 1, d: L('writes its own', 'пишет свою')}, {c: 'out[i] = s[t];', k: 'r', own: 1, d: L('reads its own', 'читает свою')}];
const PHC = ['var(--te)', 'var(--vi)', 'var(--au)'];
function rBI(el) {
  const cuts = [BI.a ? 1 : 0, BI.b ? 2 : 0].filter(Boolean), ph = []; let cur = [];
  BACC.forEach((a, i) => { if (cuts.includes(i)) { ph.push(cur); cur = []; } cur.push(a); }); ph.push(cur);
  const verdict = p => {
    const w = p.filter(a => a.k === 'w'), r = p.filter(a => a.k === 'r');
    if (!w.length) return ['ok', L('Nobody writes', 'Никто не пишет'), L('reads cannot conflict: no checks needed', 'чтения не конфликтуют: проверки не нужны')];
    if (w.every(a => a.own) && r.every(a => a.own)) return ['test', L('Each its own', 'Каждый своё'), L('a thread writes and reads only s[t]: no race, since t = threadIdx.x differs between the threads of a one-dimensional block', 'поток пишет и читает только s[t]: гонки нет, потому что t = threadIdx.x у потоков одномерного блока разный')];
    return ['bad', L('Own write, another\'s read', 'Пишет своё, читает чужое'), L('thread t reads s[255 − t], which thread 255 − t writes in the same phase: a race', 'поток t читает s[255 − t], которую поток 255 − t пишет в той же фазе: гонка')];
  };
  let k = 0; const lines = [];
  ph.forEach((p, pi) => p.forEach(a => {
    lines.push(`<div style="--c:${PHC[pi % 3]}">${esc(a.c)}   // ${esc(a.d)}</div>`); k++;
    if (k === 1) lines.push(`<label class="${BI.a ? '' : 'off'}"><input type="checkbox" id="bA" ${BI.a ? 'checked' : ''}> __syncthreads();   // ${L('barrier A', 'барьер A')}</label>`);
    if (k === 2) lines.push(`<label class="${BI.b ? '' : 'off'}"><input type="checkbox" id="bB" ${BI.b ? 'checked' : ''}> __syncthreads();   // ${L('barrier B', 'барьер B')}</label>`);
  }));
  const vs = ph.map(verdict), any = vs.some(v => v[0] === 'bad');
  el.innerHTML = `<div class="aw"><div>
    <p>${L('Barriers cut a block\'s code into <b>phases</b>. Accesses in different phases are ordered by a barrier, so a race can only be inside a phase, and there it is enough to know who writes and who reads. The analysis labels each shared-memory access: does the thread write, and does it touch its own cell? Untick a barrier and two phases merge.',
      'Барьеры режут код блока на <b>фазы</b>. Обращения из разных фаз упорядочены барьером, поэтому гонка возможна только внутри фазы, а там достаточно знать, кто пишет и кто читает. Анализ помечает каждое обращение к разделяемой памяти: пишет ли поток и трогает ли свою ячейку? Снимите барьер, и две фазы сольются.')}</p>
    <div class="ph">${lines.join('')}</div>
  </div><div>
    <div class="lbl">${L('Phases and their verdicts', 'Фазы и их вердикты')}</div>
    <div class="pv">${vs.map((v, i) => `<div style="--c:${PHC[i % 3]}"><b>${L('Phase', 'Фаза')} ${i + 1}: ${v[1]}</b>${v[2]}</div>`).join('')}</div>
    ${VD(any ? 'bad' : 'test', any ? L('<b>A race in shared memory.</b> Put the barrier back and the phase splits into clean ones.', '<b>Гонка в разделяемой памяти.</b> Верните барьер, и фаза распадётся на чистые.') : L('<b>No races</b>, assuming a one-dimensional block, for which the kernel is written, since t is then unique. A verifier states such assumptions about the launch explicitly.', '<b>Гонок нет</b> при допущении, что блок одномерный, как и задумано в ядре: тогда t уникален. Верификатор формулирует такие допущения о запуске явно.'))}
    <p class="lim">${L('<b>The cost.</b> Phases are defined only for block barriers. A barrier inside a branch, the last kind in the catalogue, breaks the partition. Between blocks there are no phases at all, so global memory needs other arguments, such as own cells or read-only buffers. <b>Used in:</b> GPUVerify (barrier invariants), GRace (static pruning of checks).',
      '<b>Цена.</b> Фазы определены только для барьеров блока. Барьер внутри ветки, последний вид в каталоге, ломает разбиение. Между блоками фаз нет вовсе, поэтому для глобальной памяти нужны другие доводы, например свои ячейки или буферы только для чтения. <b>Где используется:</b> GPUVerify (инварианты барьеров), GRace (статическое отсечение проверок).')}</p>
  </div></div>`;
  $('bA').onchange = e => { BI.a = e.target.checked; rBI(el); $('bA').focus(); };
  $('bB').onchange = e => { BI.b = e.target.checked; rBI(el); $('bB').focus(); };
}

/* C. index uniqueness */
const IE = [
  {c: 'blockIdx.x * blockDim.x + threadIdx.x', g: 1, f: (x, y, b, X) => b * X + x, n: L('Unique for a 1-D block. In a 2-D block threadIdx.y is not part of the index, so the rows of a block write the same cells, and the answer depends on the launch shape.', 'Уникален для одномерного блока. В двумерном блоке threadIdx.y в индекс не входит, и строки блока пишут в одни и те же ячейки, поэтому ответ зависит от формы запуска.')},
  {c: 'threadIdx.x % 32', g: 0, f: x => x % 32, n: L('Unique only if the block has at most 32 threads in x. Otherwise threads t and t + 32 land in the same cell.', 'Уникален, только если в блоке не больше 32 потоков по x. Иначе потоки t и t + 32 попадают в одну ячейку.')},
  {c: '255 - threadIdx.x', g: 0, f: x => 255 - x, n: L('As a strictly decreasing function of the id, the index is unique for any 1-D block size. In a 2-D block threadIdx.y again plays no part.', 'Как строго убывающая функция номера, индекс уникален при любом размере одномерного блока. В двумерном блоке threadIdx.y снова не участвует.')},
  {c: 'threadIdx.x / 2', g: 0, f: x => Math.floor(x / 2), n: L('Never unique, since threads 2k and 2k + 1 share a cell. That is harmless if both only read and a race if they write.', 'Никогда не уникален: потоки 2k и 2k + 1 делят ячейку. Если оба только читают, это безвредно, а если пишут, это гонка.')},
  {c: 'threadIdx.y * 32 + threadIdx.x', g: 0, f: (x, y) => y * 32 + x, n: L('Unique if blockDim.x ≤ 32; otherwise row y runs into the cells of row y + 1.', 'Уникален при blockDim.x ≤ 32; иначе строка y заезжает в ячейки строки y + 1.')}];
const IL = [[2, 256, 1], [2, 128, 2], [2, 32, 8], [2, 512, 1]];
const IS = {e: 0, l: 0};
function rInj(el) {
  el.innerHTML = `<div class="aw"><div>
    <p>${L('If the write address is an <b>injective</b> function of the thread id, different threads touch different cells, and that write cannot race. For affine indices such as a·t + b·blockIdx + c this is decided exactly, but the answer often depends on the launch shape. The analysis therefore answers "yes, if the block is one-dimensional" rather than "yes", and a verifier needs the shape as an assumption. GPUVerify takes the block and grid sizes as parameters.',
      'Если адрес записи — <b>инъективная</b> функция номера потока, разные потоки трогают разные ячейки, и эта запись не может участвовать в гонке. Для аффинных индексов вида a·t + b·blockIdx + c это решается точно, но ответ часто зависит от формы запуска. Поэтому анализ отвечает «да, если блок одномерный» вместо простого «да», и верификатору форма нужна как допущение. GPUVerify принимает размеры блока и сетки как параметры.')}</p>
    <div class="lbl">${L('Write index', 'Индекс записи')}</div><div class="mono" id="iE"></div>
    <div class="lbl" style="margin-top:12px">${L('Launch: blocks × threads', 'Запуск: блоки × потоки')}</div><div class="mono" id="iL"></div>
  </div><div>
    <pre id="iC"></pre><div id="iV"></div><div class="im" id="iM"></div><p class="cap" id="iT"></p>
    <p class="lim">${L('<b>The cost.</b> It works for affine indices. Division, modulo and indices loaded from memory, like <code>idx[t]</code>, need separate rules or make the question undecidable at compile time. A mistake here is dangerous. An analysis that wrongly calls an index unique removes the check on a real race. <b>Used in:</b> GPUVerify, the static analysis of GRace, polyhedral compilers.',
      '<b>Цена.</b> Приём работает для аффинных индексов. Деление, остаток и индексы из памяти, вроде <code>idx[t]</code>, требуют отдельных правил или делают вопрос неразрешимым при компиляции. Ошибка здесь опасна. Анализ, ошибочно признавший индекс уникальным, снимет проверку с настоящей гонки. <b>Где используется:</b> GPUVerify, статический анализ GRace, полиэдральные компиляторы.')}</p>
  </div></div>`;
  seg($('iE'), IE.map(e => esc(e.c)), IS.e, i => { IS.e = i; drawInj(); });
  seg($('iL'), IL.map(l => `${l[0]} × ${l[1]}${l[2] > 1 ? '×' + l[2] : ''}`), IS.l, i => { IS.l = i; drawInj(); });
  drawInj();
}
function drawInj() {
  const E = IE[IS.e], [GB, BX, BY] = IL[IS.l], seen = new Map(), cnt = new Map(); let col = null; const nb = E.g ? GB : 1;
  for (let b = 0; b < nb; b++) for (let y = 0; y < BY; y++) for (let x = 0; x < BX; x++) {
    const a = E.f(x, y, b, BX), k = [b, x, y]; cnt.set(a, (cnt.get(a) || 0) + 1);
    if (seen.has(a)) { if (!col) col = [seen.get(a), k, a]; } else seen.set(a, k);
  }
  const thr = nb * BX * BY, nm = k => E.g ? L(`block ${k[0]}, thread (${k[1]}, ${k[2]})`, `блок ${k[0]}, поток (${k[1]}, ${k[2]})`) : L(`thread (${k[1]}, ${k[2]})`, `поток (${k[1]}, ${k[2]})`);
  $('iC').textContent = `${E.g ? 'out' : 'tile'}[${E.c}] = …;\n// ${E.g ? L('global memory, all blocks', 'глобальная память, все блоки') : L('shared memory, one block', 'разделяемая память, один блок')}\n// ${L('launch', 'запуск')}: <<<${GB}, dim3(${BX}, ${BY})>>>`;
  $('iV').innerHTML = VD(col ? 'bad' : 'test', col ? L(`<b>Not unique.</b> ${nm(col[0])} and ${nm(col[1])} write cell ${col[2]}. A race if both write.`, `<b>Не уникален.</b> ${nm(col[0])} и ${nm(col[1])} пишут в ячейку ${col[2]}. Гонка, если оба пишут.`)
    : L(`<b>Unique</b> on this launch: ${nf(thr)} threads, ${nf(seen.size)} distinct cells.`, `<b>Уникален</b> на этом запуске: ${nf(thr)} ${plu(thr, 'поток', 'потока', 'потоков')}, ${nf(seen.size)} ${plu(seen.size, 'разная ячейка', 'разные ячейки', 'разных ячеек')}.`));
  let h = '', i = 0;
  for (let b = 0; b < nb; b++) for (let y = 0; y < BY; y++) for (let x = 0; x < BX; x++) { if (i < 512) h += `<i class="${cnt.get(E.f(x, y, b, BX)) > 1 ? 'x' : 'u'}"></i>`; i++; }
  $('iM').innerHTML = h;
  $('iT').textContent = E.n + ' ' + L(`Each square is a thread${thr > 512 ? ' (first 512 shown)' : ''}; copper ones share a cell with another thread.`, `Каждый квадрат — поток${thr > 512 ? ' (показаны первые 512)' : ''}; медные делят ячейку с другим потоком.`);
}

/* D. read-only and aliasing */
const RO = {l: 0};
const RL = [
  {c: 'k<<<g, b>>>(a, out, n);', w: [0, 0, 8], o: [1, 0, 8], v: 'test', t: L('<b>Checks on reads of w can go.</b> The code never writes through w, and here w and out are separate allocations, so the no-aliasing assumption holds.', '<b>Проверки чтений w можно снять.</b> Код никогда не пишет через w, а w и out здесь — разные выделения памяти, так что допущение об отсутствии псевдонимов выполнено.')},
  {c: 'k<<<g, b>>>(buf, buf + 12, n);', w: [0, 0, 8], o: [0, 12, 8], v: 'unk', t: L('<b>The assumption is false, yet there is no race.</b> The ranges do not overlap. An analysis that knows only "the pointers may alias" has to keep the checks. Showing that the ranges are disjoint needs their sizes, which the code alone does not give.', '<b>Допущение ложно, но гонки нет.</b> Диапазоны не пересекаются. Анализ, который знает только «указатели могут совпадать», обязан оставить проверки. Чтобы показать, что диапазоны не пересекаются, нужны их размеры, а из одного кода их не узнать.')},
  {c: 'k<<<g, b>>>(buf, buf + 1, n);', w: [0, 0, 8], o: [0, 1, 8], v: 'bad', t: L('<b>The assumption is false, and there is a race.</b> Thread i writes out[i] = buf[i + 1], and thread i + 1 reads w[i + 1], the same buf[i + 1]. A tool that assumed no aliasing would drop the checks on w and miss this race, while a detector that checks every access finds it.', '<b>Допущение ложно, и гонка есть.</b> Поток i пишет out[i] = buf[i + 1], а поток i + 1 читает w[i + 1], ту же buf[i + 1]. Инструмент, допустивший отсутствие псевдонимов, снял бы проверки с w и пропустил эту гонку, а детектор, проверяющий каждое обращение, её найдёт.')}];
function rRO(el) {
  const R = RL[RO.l], N = 24, sep = R.o[0] === 1;
  const cells = Array.from({length: N}, (_, k) => { const inW = k >= R.w[1] && k <= R.w[1] + R.w[2], inO = !sep && k >= R.o[1] && k < R.o[1] + R.o[2]; return `<i class="${inW && inO ? 'cB' : inW ? 'cR' : inO ? 'cW' : 'al'}">${k}</i>`; }).join('');
  el.innerHTML = `<div class="aw"><div>
    <p>${L('A buffer the kernel never writes cannot take part in a race, so every check on reads from it can go. The proof has two halves. One is in the code: find all writes and make sure none goes through w. The other is about the arguments: no other pointer may point into the same memory. The code alone cannot show that, so an analysis takes it as an assumption, the one <code>__restrict__</code> states.',
      'Буфер, в который ядро не пишет, не может участвовать в гонке, поэтому все проверки чтений из него можно снять. У доказательства две половины. Одна в коде: найти все записи и убедиться, что ни одна не идёт через w. Другая касается аргументов: никакой другой указатель не должен указывать в ту же память. Из одного кода этого не видно, поэтому анализ берёт это как допущение — то самое, которое выражает <code>__restrict__</code>.')}</p>
    ${codeHTML([['__global__ void k(const float *w, float *out, int n) {', ''], ['  int i = blockIdx.x * blockDim.x + threadIdx.x;', ''], ['  if (i < n) out[i] = w[i] + w[i + 1];', 'a'], ['}', '']])}
    <div class="lbl">${L('Launch', 'Запуск')}</div><div class="mono" id="rL"></div>
    <p class="cap">${L('<code>const</code> and <code>__restrict__</code> do not settle it. The first does not stop a write through another pointer, and the second is a promise to the compiler that nobody checks.', '<code>const</code> и <code>__restrict__</code> вопрос не решают. Первый не запрещает запись через другой указатель, а второй даёт компилятору обещание, которое никто не проверяет.')}</p>
  </div><div>
    <div class="lbl">${L('Memory: teal is read as w (including w[n]), copper is written as out, striped is both', 'Память: бирюзовое читается как w (включая w[n]), медное пишется как out, полосатое — и то и другое')}</div>
    <div class="mrow"><span>${sep ? L('buffer a', 'буфер a') : 'buf'}</span><div class="cells">${sep ? Array.from({length: N}, (_, k) => `<i class="${k <= 8 ? 'cR' : 'al'}">${k}</i>`).join('') : cells}</div></div>
    ${sep ? `<div class="mrow"><span>${L('buffer out', 'буфер out')}</span><div class="cells">${Array.from({length: N}, (_, k) => `<i class="${k < 8 ? 'cW' : 'al'}">${k}</i>`).join('')}</div></div>` : ''}
    ${VD(R.v, R.t)}
    <p class="lim">${L('<b>The cost.</b> The analysis must see every write of the kernel, including calls and atomics. A write through a pointer of unknown origin breaks the proof. <b>Used in:</b> verifiers and detectors that prune checks; the CUDA compiler uses the same fact, given <code>const</code> and <code>__restrict__</code>, for the read-only data cache (<code>__ldg</code>).',
      '<b>Цена.</b> Анализ должен видеть все записи ядра, включая вызовы и атомарные операции. Запись через указатель неизвестного происхождения ломает доказательство. <b>Где используется:</b> верификаторы и детекторы, отсекающие проверки; компилятор CUDA пользуется тем же фактом, при <code>const</code> и <code>__restrict__</code>, для кэша только для чтения (<code>__ldg</code>).')}</p>
  </div></div>`;
  seg($('rL'), RL.map(l => esc(l.c)), RO.l, i => { RO.l = i; rRO(el); $('rL').querySelectorAll('.btn')[i].focus(); });
}
const SA = [
  {n: L('Two arbitrary threads', 'Два произвольных потока'), s: 'GPUVerify', r: rTwo},
  {n: L('Barrier intervals', 'Барьерные интервалы'), s: L('phases of shared memory', 'фазы разделяемой памяти'), r: rBI},
  {n: L('Index uniqueness', 'Уникальность индекса'), s: L('own cells', 'свои ячейки'), r: rInj},
  {n: L('Read-only and aliasing', 'Только чтение и псевдонимы'), s: L('buffers never written', 'буферы без записи'), r: rRO}];
const SAS = {i: 0};
function drawSA() {
  $('sT').innerHTML = SA.map((a, i) => `<button class="${i === SAS.i ? 'on' : ''}" data-i="${i}" aria-pressed="${i === SAS.i}">${esc(a.n)}<span>${esc(a.s)}</span></button>`).join('');
  safe(() => SA[SAS.i].r($('sB')));
}
$('sT').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { SAS.i = +b.dataset.i; drawSA(); $('sT').querySelector(`[data-i="${SAS.i}"]`).focus(); } });
drawSA();
const SH = L(['Analysis', 'What it proves', 'What it assumes', 'Where it falls short', 'Used in'], ['Анализ', 'Что доказывает', 'Что допускает', 'Где не справляется', 'Где используется']);
const SSUM = RU ? [
  ['Два произвольных потока', 'нет гонки ни для одной пары потоков ядра', 'размеры блока и сетки как параметры', 'адреса из разделяемой памяти и данных: нужны инварианты', 'GPUVerify, Faial'],
  ['Барьерные интервалы', 'в фазе никто не пишет или каждый пишет своё', 'одномерный блок, если «своё» — по threadIdx.x', 'барьер в ветке; глобальная память между блоками', 'GPUVerify, GRace'],
  ['Уникальность индекса', 'разные потоки пишут в разные ячейки', 'форма сетки и блока, диапазон индексов', 'деление, остаток, индексы из памяти', 'GPUVerify, GRace, полиэдральные компиляторы'],
  ['Только чтение и псевдонимы', 'буфер никто не пишет', 'никакой другой аргумент не указывает в ту же память', 'записи через неизвестные указатели', 'верификаторы; кэш только для чтения в nvcc'],
  ['Протоколы и символьное исполнение', 'нет гонки (протокол) или вход с гонкой (символы)', 'ничего или допущения о данных', 'данные в индексах; взрыв числа путей', 'Faial, GKLEE, PUG, Simulee']] : [
  ['Two arbitrary threads', 'no race for any pair of threads in the kernel', 'block and grid sizes as parameters', 'addresses from shared memory and data: needs invariants', 'GPUVerify, Faial'],
  ['Barrier intervals', 'that in a phase nobody writes or each writes its own', 'a 1-D block, if "own" means by threadIdx.x', 'barrier in a branch; global memory between blocks', 'GPUVerify, GRace'],
  ['Index uniqueness', 'that different threads write different cells', 'grid and block shape, index range', 'division, modulo, indices from memory', 'GPUVerify, GRace, polyhedral compilers'],
  ['Read-only and aliasing', 'that no thread writes the buffer', 'that no other argument points into the same memory', 'writes through unknown pointers', 'verifiers; the read-only cache in nvcc'],
  ['Protocols and symbolic execution', 'no race (protocol) or an input with a race (symbols)', 'nothing, or assumptions about data', 'data in indices; path explosion', 'Faial, GKLEE, PUG, Simulee']];
$('sSH').innerHTML = SH.map(h => `<th>${h}</th>`).join('');
document.querySelector('#sS tbody').innerHTML = SSUM.map(r => '<tr>' + r.map((c, i) => `<td data-l="${SH[i]}">${esc(c)}</td>`).join('') + '</tr>').join('');

/* ---------- tools table ---------- */
const TH = L(['Tool', 'How it works', 'What it sees', 'Cost', 'Availability'], ['Инструмент', 'Как работает', 'Что видит', 'Цена', 'Доступность']);
const TT = RU ? [
  ['g', 'Динамические детекторы: проверяют обращения во время запуска'],
  ['compute-sanitizer racecheck', 'NVIDIA; проверяет обращения к разделяемой памяти во время запуска (устройство не опубликовано)', 'разделяемая память; конфликты RAW, WAR, WAW', '≈ 178×', 'в CUDA Toolkit, закрытый'],
  ['compute-sanitizer synccheck', 'NVIDIA; проверяет барьеры и маски варпов', 'барьер в ветке, неверные маски', '—', 'в CUDA Toolkit'],
  ['iGUARD (SOSP 2021)', 'бинарная инструментация через NVBit; теневая память на адрес; моделирует области видимости и независимое планирование', 'глобальная память', '≈ 159×', 'открытый код'],
  ['BARRACUDA (PLDI 2017)', 'бинарный анализ; happens-before с fence и атомиками', 'глобальная и разделяемая память', '—', 'исследовательский'],
  ['HiRace (SC 2024)', 'переписывание исходника; автомат состояний на адрес; массивы выбираются вручную', 'выбранные массивы', '—', 'исследовательский'],
  ['SuperCollider (PLDI 2026)', 'без теневой памяти: повторяет каждое обращение после случайной задержки и сравнивает значения', 'глобальная и разделяемая память; пропускает записи вне окна ожидания', '≈ 5,9×', 'исследовательский (NVIDIA)'],
  ['ScoRD (ISCA 2020)', 'аппаратная поддержка в модели GPU', 'гонки областей видимости', 'симуляция', 'предложение архитектуры'],
  ['Simulee (ICSE 2020)', 'моделирует обращения к памяти и ищет ошибки синхронизации', 'гонки, расхождение на барьерах', '—', 'исследовательский'],
  ['CURD (PLDI 2018)', 'для ядер только с барьерами сравнивает множества чтений и записей барьерных интервалов, иначе векторные часы', 'глобальная и разделяемая память', '—', 'исследовательский'],
  ['g', 'Статические верификаторы: доказывают отсутствие гонок для всех запусков'],
  ['GPUVerify (OOPSLA 2012)', 'два символьных потока, инварианты барьеров, Boogie', 'гонки и расхождение на барьерах; ложные тревоги', 'при компиляции', 'открытый код'],
  ['Faial (CAV 2021)', 'протоколы обращений к памяти', 'гонки в ядре', 'при компиляции', 'открытый код'],
  ['GKLEE (PPoPP 2012)', 'символьное исполнение ядер, генерация тестов', 'гонки, расхождение', 'время анализа', 'исследовательский'],
  ['g', 'Статическое отсечение проверок перед детектором'],
  ['GRace (PPoPP 2011)', 'решатель линейных ограничений доказывает часть обращений свободными от гонок; остальные проверяет свой детектор', 'разделяемая память; считает варпы идущими шаг в шаг', '—', 'исследовательский']] : [
  ['g', 'Dynamic detectors: check accesses during a run'],
  ['compute-sanitizer racecheck', 'NVIDIA; checks shared-memory accesses during the run (internals not published)', 'shared memory; RAW, WAR, WAW hazards', '≈ 178×', 'in the CUDA Toolkit, closed source'],
  ['compute-sanitizer synccheck', 'NVIDIA; checks barriers and warp masks', 'barrier in a branch, wrong masks', '—', 'in the CUDA Toolkit'],
  ['iGUARD (SOSP 2021)', 'binary instrumentation via NVBit; shadow memory per address; models scopes and independent scheduling', 'global memory', '≈ 159×', 'open source'],
  ['BARRACUDA (PLDI 2017)', 'binary analysis; happens-before with fences and atomics', 'global and shared memory', '—', 'research'],
  ['HiRace (SC 2024)', 'source rewriting; a state machine per address; arrays picked by hand', 'selected arrays', '—', 'research'],
  ['SuperCollider (PLDI 2026)', 'no shadow memory: repeats each access after a random delay and compares the values', 'global and shared memory; misses writes outside the delay window', '≈ 5.9×', 'research (NVIDIA)'],
  ['ScoRD (ISCA 2020)', 'hardware support in a GPU model', 'scope races', 'simulated', 'architecture proposal'],
  ['Simulee (ICSE 2020)', 'models memory accesses and searches for synchronisation bugs', 'races, barrier divergence', '—', 'research'],
  ['CURD (PLDI 2018)', 'for kernels with barriers only, intersects the read and write sets of barrier intervals; otherwise vector clocks', 'global and shared memory', '—', 'research'],
  ['g', 'Static verifiers: prove race freedom for all launches'],
  ['GPUVerify (OOPSLA 2012)', 'two symbolic threads, barrier invariants, Boogie', 'races and barrier divergence; false alarms', 'compile time', 'open source'],
  ['Faial (CAV 2021)', 'memory access protocols', 'races in a kernel', 'compile time', 'open source'],
  ['GKLEE (PPoPP 2012)', 'symbolic execution of kernels, test generation', 'races, divergence', 'analysis time', 'research'],
  ['g', 'Static pruning of checks in front of a detector'],
  ['GRace (PPoPP 2011)', 'a linear constraint solver proves some accesses race-free; its own detector checks the rest', 'shared memory; assumes lockstep warps', '—', 'research']];
$('tTH').innerHTML = TH.map(h => `<th>${h}</th>`).join('');
document.querySelector('#tT tbody').innerHTML = TT.map(r => r[0] === 'g' ? `<tr class="grp"><td colspan="5">${esc(r[1])}</td></tr>` : '<tr>' + r.map((c, i) => `<td data-l="${TH[i]}"${i === 3 && /^[≈—]/.test(c) ? ' class="num"' : ''}>${esc(c)}</td>`).join('') + '</tr>').join('');

/* ---------- patterns ---------- */
const FP = RU ? [
  ['Каждый поток пишет только свои ячейки', 'Поток пишет только в принадлежащие ему ячейки, а общие данные только читает. Такой приём надёжнее всех: гонке негде случиться, и это легко доказать.', 'out[i] = f(in, i);   // i — номер потока\n// никто не пишет в чужой out[j]'],
  ['Приватизировать, потом свести', 'Вместо одного общего счётчика у каждого потока или блока свой, а в конце выполняется одно сведение, и потерянных обновлений нет. {hot} Обновления одного адреса аппаратура выполняет по одному, поэтому приватизация сокращает число обновлений горячего адреса с одного на поток до одного на блок.', '__shared__ int h[256];   // гистограмма блока\nif (t < 256) h[t] = 0;\n__syncthreads();         // обнулить до подсчёта\natomicAdd(&h[bin], 1);   // атомарная операция в разделяемой памяти: на кристалле, конкуренция только внутри блока\n__syncthreads();\nif (t < 256) atomicAdd(&hist[t], h[t]);'],
  ['Атомарные операции с правильной областью видимости', 'У атомарных операций libcu++ область видимости задаётся явно: thread_scope_block — внутри блока, thread_scope_device — между блоками, thread_scope_system — с хостом.', 'cuda::atomic_ref<int, cuda::thread_scope_device> c(*p);\nc.fetch_add(1, cuda::memory_order_relaxed);'],
  ['Фазы и двойная буферизация', 'Барьеры делят код на фазы, а два буфера чередуются. Пока одни потоки читают буфер k, другие пишут k + 1.', 'for (int k = 0; k < K; ++k) {\n  buf[(k + 1) % 2][t] = load(k + 1);\n  compute(buf[k % 2]);\n  __syncthreads();\n}'],
  ['Варпы: только *_sync', 'Не рассчитывайте, что потоки варпа идут в ногу. Обменивайтесь данными через shuffle, синхронизируйтесь через __syncwarp и передавайте каждой операции маску участников.', 'v += __shfl_xor_sync(0xffffffff, v, 16);\nunsigned m = __ballot_sync(0xffffffff, p);'],
  ['Потоки команд: явные зависимости', 'Каждая зависимость между потоками команд выражается событием. Ещё лучше граф операций, где зависимости входят в саму структуру.', 'cudaEventRecord(e, s1);\ncudaStreamWaitEvent(s2, e);\n// или cudaGraph: узлы и рёбра']] : [
  ['Each thread writes only its own cells', 'A thread writes only cells that belong to it and only reads shared data. This is the most reliable pattern. There is nowhere for a race to happen, and race freedom is easy to prove.', 'out[i] = f(in, i);   // i is the thread id\n// nobody writes another thread\'s out[j]'],
  ['Privatise, then combine', 'Instead of one shared counter, each thread or block keeps its own, and a single combine runs at the end, so no update is lost. {hot} The hardware applies updates to one address one at a time, so privatising cuts the updates to the hot address from one per thread to one per block.', '__shared__ int h[256];   // the block\'s histogram\nif (t < 256) h[t] = 0;\n__syncthreads();         // zero before counting\natomicAdd(&h[bin], 1);   // shared-memory atomic: on-chip, contended only within the block\n__syncthreads();\nif (t < 256) atomicAdd(&hist[t], h[t]);'],
  ['Atomics with the right scope', 'libcu++ atomics take an explicit scope: thread_scope_block within a block, thread_scope_device across blocks, thread_scope_system with the host.', 'cuda::atomic_ref<int, cuda::thread_scope_device> c(*p);\nc.fetch_add(1, cuda::memory_order_relaxed);'],
  ['Phases and double buffering', 'Barriers split the code into phases, and two buffers alternate. While some threads read buffer k, others write k + 1.', 'for (int k = 0; k < K; ++k) {\n  buf[(k + 1) % 2][t] = load(k + 1);\n  compute(buf[k % 2]);\n  __syncthreads();\n}'],
  ['Warps: *_sync only', 'Do not rely on the warp moving together. Exchange data through shuffles, synchronise with __syncwarp, and give every operation its member mask.', 'v += __shfl_xor_sync(0xffffffff, v, 16);\nunsigned m = __ballot_sync(0xffffffff, p);'],
  ['Streams: explicit dependencies', 'Every dependency between streams is an event. Better still is a graph of operations in which dependencies are part of the structure.', 'cudaEventRecord(e, s1);\ncudaStreamWaitEvent(s2, e);\n// or cudaGraph: nodes and edges']];
/* the single-hot-counter histogram recorded for chapter 14 (runs/2026-12-20) answers what contention costs */
const HOT = (() => {
  const h = rec('14-patterns_histogram', 'histogram'); if (!h) return L('Chapter 14 measures what contention costs.', 'Сколько стоит конкуренция, измеряет глава 14.');
  const N = Math.max(...h.map(r => r.n)), g = h.find(r => r.data === 'single' && r.variant === 'global_atomics' && r.n === N), q = h.find(r => r.data === 'single' && r.variant === 'shared_private' && r.n === N);
  const x = nf(q.gbps / g.gbps, 0), gu = h.find(r => r.data === 'uniform' && r.variant === 'global_atomics' && r.n === N), qu = h.find(r => r.data === 'uniform' && r.variant === 'shared_private' && r.n === N);
  return L(`<a href="patterns.html#histogram">Chapter 14</a> measured a single hot counter. With every byte of the input the same, so that every update goes to one counter, the histogram with one <code>atomicAdd</code> per byte in global memory counts ${nf(g.gbps, 1)} GB/s of input, and the privatised one ${nf(q.gbps, 0)} GB/s, ${x} times as fast. From uniform bytes to a single value, global atomics fall from ${nf(gu.gbps, 1)} to ${nf(g.gbps, 1)} GB/s and the privatised kernel from ${nf(qu.gbps, 0)} to ${nf(q.gbps, 0)} <span class="tag rec">${esc(G.t('recorded'))}</span>.`,
    `<a href="patterns.html#histogram">Глава 14</a> измерила один горячий счётчик. Когда все байты входа одинаковы и каждое обновление идёт в один счётчик, гистограмма с одним <code>atomicAdd</code> на байт в глобальной памяти обрабатывает ${nf(g.gbps, 1)} ГБ/с входа, а приватизированная — ${nf(q.gbps, 0)} ГБ/с, в ${x} раз быстрее. От равномерных байтов к одному значению глобальные атомарные операции падают с ${nf(gu.gbps, 1)} до ${nf(g.gbps, 1)} ГБ/с, а приватизация — с ${nf(qu.gbps, 0)} до ${nf(q.gbps, 0)} <span class="tag rec">${esc(G.t('recorded'))}</span>.`);
})();
$('fP').innerHTML = FP.map(p => `<div class="panel"><h3>${esc(p[0])}</h3><p>${esc(p[1]).replace('{hot}', HOT)}</p><pre data-hl="${/\btl\./.test(p[2]) ? 'python' : 'cuda'}">${esc(p[2])}</pre></div>`).join('');

/* ---------- labelled kernel ---------- */
const LG = [
  ['__global__ void step(const float *w, const int *cfg,', ''], ['                     float *out, int *hist, int n) {', ''], ['  __shared__ float tile[256];', ''], ['  int t = threadIdx.x;', ''], ['  int i = blockIdx.x * blockDim.x + t;', ''],
  ['  int mode = cfg[0];', 'ro', L('read-only', 'только чтение'), L('The kernel never writes through cfg. If no other argument points into it (the no-aliasing assumption that __restrict__ states), no thread can write what this read sees, and the read needs no check.', 'Ядро никогда не пишет через cfg. Если никакой другой аргумент не указывает в ту же память (допущение об отсутствии псевдонимов, которое выражает __restrict__), никто не может записать то, что читается здесь, и чтение не нужно проверять.')],
  ['  tile[t] = i < n ? w[i] : 0.f;', 'bi', L('read-only · own cell', 'только чтение · своя ячейка'), L('The read of w[i] comes from a read-only buffer, under the same assumption. For the store to tile[t], every thread of a one-dimensional block has its own t, so each writes its own shared slot. A linear-constraint analysis, like the one in GRace, proves that from the index.', 'Чтение w[i] идёт из буфера только для чтения, при том же допущении. Для записи в tile[t] важно, что в одномерном блоке у каждого потока свой t, и каждый пишет свою ячейку разделяемой памяти. Анализ линейных ограничений, вроде того, что в GRace, доказывает это по индексу.')],
  ['  __syncthreads();', ''],
  ['  float s = tile[255 - t];', 'bi', L('barrier interval', 'барьерный интервал'), L('After the barrier nobody writes tile, so no read in this phase can race. Proved from the code alone.', 'После барьера tile никто не пишет, и ни одно чтение в этой фазе не может участвовать в гонке. Доказано по одному коду.')],
  ['  if (i < n) {', ''],
  ['    out[i] = s * mode;', 'own', L('own cell', 'своя ячейка'), L('i = blockIdx.x * blockDim.x + t is different for every thread of a one-dimensional grid, so only thread i writes out[i]. Proved from the index, as for tile[t].', 'i = blockIdx.x * blockDim.x + t у каждого потока одномерной сетки свой, поэтому out[i] пишет только поток i. Доказано по индексу, как для tile[t].')],
  ['    out[i + n] = s;', 'own', L('own cell', 'своя ячейка'), L('By the same rule, i + n is unique to the thread, and since i < n it never meets an index j < n of the store above.', 'По тому же правилу i + n у каждого потока свой и при i < n не совпадает ни с одним индексом j < n записи выше.')],
  ['  }', ''],
  ['  hist[mode] += 1;', 'chk', L('checked', 'проверяется'), L('The check stays: all threads add to one cell of hist. This is a real race, the lost update of the catalogue.', 'Проверка остаётся: все потоки прибавляют к одной ячейке hist. Это настоящая гонка, потерянное обновление из каталога.')],
  ['}', '']];
const GS = {k: 13};
function drawChecks() {
  $('gC').innerHTML = LG.map((l, i) => `<button type="button" class="${l[1]}${i === GS.k ? ' on' : ''}" data-k="${i}" aria-pressed="${i === GS.k}"><span>${esc(l[0])}</span><span>${l[2] || ''}</span></button>`).join('');
  const l = LG[GS.k], v = $('gV');
  v.className = 'vd ' + (l[1] === 'chk' ? 'bad' : l[3] ? 'ok' : 'unk');
  v.textContent = l[3] || L('No memory access here that a detector checks.', 'Здесь нет обращения к памяти, которое проверял бы детектор.');
}
$('gC').addEventListener('click', e => { const d = e.target.closest('[data-k]'); if (d) { GS.k = +d.dataset.k; drawChecks(); $('gC').querySelector(`[data-k="${GS.k}"]`).focus(); } });
safe(drawChecks);

/* ---------- live: race on your GPU ---------- */
const NT = 4096 * 256, NB = 2048, RUNS = 5;
const WG = {
  plain: '@group(0) @binding(0) var<storage, read_write> c: array<u32>;\n@compute @workgroup_size(256) fn main() { c[0] = c[0] + 1u; }',
  atomic: '@group(0) @binding(0) var<storage, read_write> c: array<atomic<u32>>;\n@compute @workgroup_size(256) fn main() { atomicAdd(&c[0], 1u); }',
  rev: b => `@group(0) @binding(0) var<storage, read_write> d: array<u32>;\nvar<workgroup> s: array<u32, 256>;\n@compute @workgroup_size(256) fn main(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) t: u32) {\n  let base = wg.x * 256u;\n  s[t] = d[base + t];\n  ${b ? 'workgroupBarrier();' : ''}\n  d[base + t] = s[255u - t];\n}`};
const V = {g: null, res: store('races.res'), busy: false};
function drawLive() {
  const r = V.res;
  if (!r) {
    $('vL').innerHTML = `<span class="tag mod">${G.t('model')}</span> ${L('Expected for a correct program', 'Ожидаемое у корректной программы')}`;
    $('vKV').innerHTML = [[nf(NT), L('counter, atomicAdd', 'счётчик, atomicAdd')], ['0', L('wrong elements, with barrier', 'неверных элементов, с барьером')], ['?', L('counter, plain', 'счётчик, обычный')], ['?', L('wrong elements, no barrier', 'неверных элементов, без барьера')]].map(a => `<div><b>${a[0]}</b>${a[1]}</div>`).join('');
    $('vT').textContent = L('Run the measurement to fill in the two question marks.', 'Запустите замер, чтобы заполнить два вопросительных знака.');
    return;
  }
  const rng = a => Math.min(...a) === Math.max(...a) ? nf(a[0]) : `${nf(Math.min(...a))}–${nf(Math.max(...a))}`;
  $('vL').innerHTML = `<span class="tag live">${G.t('live')}</span> ${L('Your GPU', 'Ваша видеокарта')}: ${esc(r.name)} · ${RUNS} ${L('runs each', 'прогонов каждого')}`;
  $('vKV').innerHTML = [[rng(r.plain), L('counter, plain', 'счётчик, обычный')], [rng(r.atomic), L('counter, atomicAdd', 'счётчик, atomicAdd')], [rng(r.nb), L('wrong elements, no barrier', 'неверных элементов, без барьера')], [rng(r.wb), L('wrong elements, with barrier', 'неверных элементов, с барьером')]].map(a => `<div><b>${a[0]}</b>${a[1]}</div>`).join('');
  const lost = Math.max(...r.plain) < NT, bad = Math.max(...r.nb) > 0;
  $('vT').textContent = (r.fb ? L('This ran on a software adapter, which emulates the GPU on the CPU, so what it does with a race says nothing about a GPU. ', 'Прогон шёл на программном адаптере, который эмулирует видеокарту на процессоре, и его поведение при гонке ничего не говорит о видеокарте. ') : '') + (lost ? (pc => r.fb ? L(`The adapter lost increments too, and at best ${pc}% arrived. `, `Адаптер тоже потерял прибавления, в лучшем случае дошло ${pc}%. `) : L(`Your GPU lost increments too, and at best ${pc}% arrived. `, `Ваша видеокарта тоже потеряла прибавления, в лучшем случае дошло ${pc}%. `))((x => nf(x, x < 1 ? 2 : 1))(Math.max(...r.plain) / NT * 100)) : L('No increment was lost in these runs. That proves nothing, since the race is still in the code. ', 'В этих прогонах ни одно прибавление не потерялось, но это ничего не доказывает: гонка в коде осталась. '))
    + (bad ? L('The reverse without a barrier went wrong as well.', 'Разворот без барьера тоже ошибся.') : (r.fb ? L('The reverse without a barrier came out right here: on this adapter the workgroup happened to run in an order that hides the race.', 'Разворот без барьера здесь вышел верным: на этом адаптере рабочая группа случайно шла в порядке, который прячет гонку.') : L('The reverse without a barrier came out right here: on this GPU and driver the workgroup happened to run in an order that hides the race.', 'Разворот без барьера здесь вышел верным: на этой видеокарте и драйвере рабочая группа случайно шла в порядке, который прячет гонку.')));
}
async function readU32(dev, buf, n) {
  const r = dev.createBuffer({size: n * 4, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST});
  const e = dev.createCommandEncoder(); e.copyBufferToBuffer(buf, 0, r, 0, n * 4); dev.queue.submit([e.finish()]);
  await r.mapAsync(GPUMapMode.READ); const a = new Uint32Array(r.getMappedRange().slice(0)); r.unmap(); r.destroy(); return a;
}
async function initLive() {
  const g = await gpu($('vSt')); if (!g) return;
  const mk = code => g.dev.createComputePipeline({layout: 'auto', compute: {module: g.dev.createShaderModule({code}), entryPoint: 'main'}});
  V.g = {...g, p: {plain: mk(WG.plain), atomic: mk(WG.atomic), nb: mk(WG.rev(0)), wb: mk(WG.rev(1))}, short: g.info.description || g.info.vendor || g.name};
  $('vRun').disabled = false;
}
async function runLive() {
  if (!V.g || V.busy) return;
  V.busy = true; $('vRun').setAttribute('aria-disabled', 'true');
  const {dev, p} = V.g, N = NB * 256;
  const cb = dev.createBuffer({size: 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST});
  const db = dev.createBuffer({size: N * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST});
  const inp = new Uint32Array(N).map((_, i) => i);
  const res = {name: V.g.short, plain: [], atomic: [], nb: [], wb: [], fb: !!(V.g.info && V.g.info.isFallbackAdapter)};
  const go = (pipe, buf, groups) => { const bg = dev.createBindGroup({layout: pipe.getBindGroupLayout(0), entries: [{binding: 0, resource: {buffer: buf}}]}); const e = dev.createCommandEncoder(); const ps = e.beginComputePass(); ps.setPipeline(pipe); ps.setBindGroup(0, bg); ps.dispatchWorkgroups(groups); ps.end(); dev.queue.submit([e.finish()]); };
  try {
    const steps = 4 * RUNS; let done = 0;
    for (const k of ['plain', 'atomic', 'nb', 'wb']) for (let r = 0; r < RUNS; r++) {
      $('vSt').innerHTML = L(`<b>Running:</b> ${done + 1} of ${steps}…`, `<b>Идёт прогон:</b> ${done + 1} из ${steps}…`);
      if (k === 'plain' || k === 'atomic') {
        dev.queue.writeBuffer(cb, 0, new Uint32Array(4)); go(p[k], cb, NT / 256);
        res[k].push((await readU32(dev, cb, 1))[0]);
      } else {
        dev.queue.writeBuffer(db, 0, inp); go(p[k], db, NB);
        const o = await readU32(dev, db, N); let bad = 0;
        for (let i = 0; i < N; i++) bad += o[i] !== ((i >> 8) << 8) + 255 - (i & 255);
        res[k].push(bad);
      }
      done++; $('vPr').style.width = (done / steps * 100) + '%';
    }
    V.res = res; store('races.res', res); drawLive();
    $('vSt').innerHTML = L(`<b>Done.</b> Ran on: ${esc(V.g.short)}. ${G.persist ? 'The result is saved in this browser.' : 'The result is kept until you leave this page.'}`, `<b>Готово.</b> Запущено на: ${esc(V.g.short)}. ${G.persist ? 'Результат сохранён в этом браузере.' : 'Результат хранится, пока вы не уйдёте с этой страницы.'}`);
  } catch (e) { $('vSt').innerHTML = L('<b>The run stopped</b> with an error.', '<b>Прогон прервался</b> с ошибкой.') + `<details><summary>${L('The browser\'s message', 'Сообщение браузера')}</summary><code>${esc(e.message || e)}</code></details>`; }
  cb.destroy(); db.destroy(); V.busy = false; $('vRun').removeAttribute('aria-disabled'); $('vRun').disabled = !V.g;
}
$('vRun').textContent = L('Run both experiments', 'Запустить оба опыта');
$('vRun').addEventListener('click', runLive);
safe(drawLive);
initLive();
}

/* ---------- recorded (runs/2026-12-20): an out-of-bounds write without a tool and under memcheck ---------- */
{
const {$, nf, rec, lang, safe} = G;
const L = (en, ru) => lang === 'ru' ? ru : en;
safe(() => {
  const r = rec('13-races_oob', 'result'); if (!r || !$('mcP')) return;
  const w = r[0];
  $('mcP').innerHTML = L(`Run without a tool, the program finds ${nf(w.wrong_elements)} wrong ${w.wrong_elements === 1 ? 'element' : 'elements'} among its ${nf(w.n)} and runs to the end <span class="tag rec">${G.t('recorded')}</span>. The stray store lands outside the array the program checks, and nothing on the host notices it.`,
    `Без инструмента программа находит ${nf(w.wrong_elements)} ${G.pl(w.wrong_elements, 'неверный элемент', 'неверных элемента', 'неверных элементов')} из ${nf(w.n)} и доходит до конца <span class="tag rec">${G.t('recorded')}</span>. Лишняя запись попадает за пределы массива, который проверяет программа, и на хосте её никто не замечает.`);
  $('mcL').innerHTML = G.recLabel('13-races_oob', L('compute-sanitizer --tool memcheck ./13-races/oob, the first lines and the summary', 'compute-sanitizer --tool memcheck ./13-races/oob, первые строки и итог'));
  $('mcT').innerHTML = L('The thread and block in the report give i = blockIdx.x × 256 + threadIdx.x = n, the first index past the end, and the address the tool names is the first byte after the buffer of n floats, which it words as "1 bytes after". The paths in the report are paths inside the recording container. The program exits with status 2: its check of <code>cudaDeviceSynchronize</code> sees the failed launch.',
    'Поток и блок из отчёта дают i = blockIdx.x × 256 + threadIdx.x = n, первый индекс за концом, а адрес, который называет инструмент, — первый байт после буфера из n чисел float; инструмент пишет об этом «1 bytes after». Пути в отчёте — пути внутри контейнера, где шла запись. Программа завершается с кодом 2: её проверка <code>cudaDeviceSynchronize</code> видит неудачный запуск.');
});
}
