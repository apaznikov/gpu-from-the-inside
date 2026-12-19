/* Landing page: the chapter die and the four-question prediction grid answered by recorded runs. */
{
const {$, esc, nf, safe, rec, recMeta, lang} = G;
const RU = lang === 'ru';
const CH = window.CHAPTERS || [];

/* the die: chapter tiles laid out as SMs around an L2 strip, memory pads at the edges */
safe(() => {
  const tile = c => `<a class="sm${c.new ? ' nw' : ''}" href="${c.slug}.html"><span class="n">${c.n}</span><span class="t">${esc(c[lang][0])}</span>${c.new ? `<span class="vh"> (${RU ? 'новая' : 'new'})</span>` : ''}</a>`;
  const extra = [['exercises.html', '✓', RU ? 'Упражнения' : 'Exercises'], ['glossary.html', 'Aa', RU ? 'Глоссарий' : 'Glossary'], ['instructors.html', '¶', RU ? 'Преподавателям' : 'Instructors']]
    .map(([h, n, t]) => `<a class="sm ex" href="${h}"><span class="n">${n}</span><span class="t">${t}</span></a>`).join('');
  const pads = n => Array.from({length: n}, () => '<i></i>').join('');
  $('die').innerHTML = `<div class="pads h">${pads(22)}</div><div class="core"><div class="gpc">${CH.slice(0, 8).map(tile).join('')}</div><div class="l2" aria-hidden="true"><span>L2</span></div><div class="gpc">${CH.slice(8).map(tile).join('')}${extra}</div></div><div class="pads h">${pads(22)}</div>`;
});

/* four predictions, each answered from window.REC. None of them is a question a chapter asks as a Predict:
   the front page must not pre-answer the chapters. */
const blk = rec('01-workers_saxpy', 'block'), str = rec('03-coalescing_stride', 'stride'),
      cpy = rec('10-async_streams', 'copy'), att = rec('11-attention_attention', 'attention');
const by = (rows, k, v) => rows && rows.find(r => r[k] === v);
/* the option whose value is closest to x on a log scale: the right answer comes from the record */
const nearest = (x, vals) => vals.reduce((b, v, i) => Math.abs(Math.log(x / v)) < Math.abs(Math.log(x / vals[b])) ? i : b, 0);
const times = x => RU ? `в ${nf(x, x < 10 ? 2 : 1)} ${G.pl(+x.toFixed(x < 10 ? 2 : 1), 'раз', 'раза', 'раз')}` : `×${nf(x, x < 10 ? 2 : 1)}`;
const Q = [
  {ch: 'workers', q: RU ? 'Ядро saxpy на 67 млн элементов запускают блоками по 32 потока вместо 256. Сколько остаётся от пропускной способности?' : 'A saxpy over 67 million elements is launched with blocks of 32 threads instead of 256. How much of the bandwidth is left?',
   o: RU ? ['почти вся', 'около 70%', 'около 1/8'] : ['nearly all of it', 'about 70%', 'about 1/8'],
   pick: () => { const x = by(blk, 'block', 32), y = by(blk, 'block', 256); return x && y ? nearest(x.gbps / y.gbps, [1, .7, .125]) : -1; },
   a: () => { const x = by(blk, 'block', 32), y = by(blk, 'block', 256); return x && y ? (RU ? `${nf(x.gbps)} ГБ/с против ${nf(y.gbps)} ГБ/с с блоками по 256: ${nf(x.gbps / y.gbps * 100)}%.` : `${nf(x.gbps)} GB/s against ${nf(y.gbps)} GB/s with blocks of 256: ${nf(x.gbps / y.gbps * 100)}%.`) : ''; }},
  {ch: 'memory', q: RU ? 'Соседние потоки читают каждый второй элемент (шаг 2) вместо идущих подряд. Какая доля пропускной способности остаётся?' : 'Adjacent threads read every second element (stride 2) instead of consecutive ones. What fraction of the bandwidth remains?',
   o: RU ? ['почти вся', 'от половины до трёх четвертей', 'около 1/32'] : ['nearly all of it', 'between a half and three quarters', 'about 1/32'],
   pick: () => { const x = by(str, 'stride', 1), y = by(str, 'stride', 2); if (!x || !y) return -1; const f = y.gbps / x.gbps; return f > .85 ? 0 : f >= .4 ? 1 : 2; },
   a: () => { const x = by(str, 'stride', 1), y = by(str, 'stride', 2); return x && y ? (RU ? `${nf(y.gbps)} ГБ/с против ${nf(x.gbps)} ГБ/с: ${nf(y.gbps / x.gbps * 100)}%.` : `${nf(y.gbps)} GB/s against ${nf(x.gbps)} GB/s: ${nf(y.gbps / x.gbps * 100)}%.`) : ''; }},
  {ch: 'async', q: RU ? 'Копирование 64 МБ на видеокарту из обычной памяти (pageable) и из закреплённой (pinned). Во сколько раз быстрее из закреплённой?' : 'Copying 64 MB to the GPU from ordinary (pageable) memory against pinned memory: how many times faster is pinned?',
   o: RU ? ['почти так же', 'в 2–3 раза', 'примерно в 10 раз'] : ['about the same', '2 to 3 times', 'about 10 times'],
   pick: () => { const x = by(cpy, 'memory', 'pageable'), y = by(cpy, 'memory', 'pinned'); return x && y ? nearest(x.ms / y.ms, [1, 2.5, 10]) : -1; },
   a: () => { const x = by(cpy, 'memory', 'pageable'), y = by(cpy, 'memory', 'pinned'); return x && y ? (RU ? `${nf(x.ms, 1)} мс против ${nf(y.ms, 2)} мс: ${times(x.ms / y.ms)}.` : `${nf(x.ms, 1)} ms against ${nf(y.ms, 2)} ms: ${times(x.ms / y.ms)}.`) : ''; }},
  {ch: 'attention', q: RU ? 'Attention при L = 8192 (attention — одна из основных операций трансформеров, L — длина последовательности): одно ядро, которое идёт по тайлам, против трёх простых ядер без тайлов. Во сколько раз быстрее одно ядро?' : 'Attention at L = 8192 (attention is a core operation of transformers, and L is the sequence length): one kernel that works tile by tile, against three simple, untiled kernels. How many times faster is the one kernel?',
   o: RU ? ['примерно в 1,5 раза', 'примерно в 10 раз', 'примерно в 100 раз'] : ['about 1.5 times', 'about 10 times', 'about 100 times'],
   pick: () => { const r = by(att, 'L', 8192); return r ? nearest(r.naive_ms / r.flash_ms, [1.5, 10, 100]) : -1; },
   a: () => { const r = by(att, 'L', 8192); return r ? (RU ? `${nf(r.naive_ms, 1)} мс против ${nf(r.flash_ms, 2)} мс: ${times(r.naive_ms / r.flash_ms)}.` : `${nf(r.naive_ms, 1)} ms against ${nf(r.flash_ms, 2)} ms: ${times(r.naive_ms / r.flash_ms)}.`) : ''; }},
];
safe(() => {
  const m = recMeta('01-workers_saxpy');
  $('hookDev').textContent = m ? m.device : '';
  const q_ = s => RU ? `«${s}»` : `“${s}”`;
  $('hook').innerHTML = Q.map((q, i) => `<div class="hq" data-i="${i}"><p id="hq${i}">${esc(q.q)}</p><div class="hopts" role="group" aria-labelledby="hq${i}">${q.o.map((o, j) => `<button class="btn" data-j="${j}" aria-pressed="false">${esc(o)}</button>`).join('')}</div><p class="ha" role="status" aria-live="polite" hidden></p><a class="hl" href="${q.ch}.html" hidden>${RU ? 'Почему — в главе' : 'Why: chapter'} ${CH.find(c => c.slug === q.ch)?.n ?? ''} →</a></div>`).join('');
  /* the first choice is the one judged, as in the chapters' Predicts, and it is kept (gft.hook.<i>) like theirs;
     later clicks only move the mark */
  const show = (box, j) => {
    const i = +box.dataset.i, q = Q[i]; q.r = q.pick();
    if (q.first == null) { const k = G.store('hook.' + i); q.first = typeof k === 'number' ? k : j; if (k === null) G.store('hook.' + i, j); }
    box.querySelectorAll('.hopts .btn').forEach((x, k) => { x.classList.toggle('right', k === q.r); x.classList.toggle('wrong', k === j && j !== q.r); x.classList.toggle('on', k === j); x.setAttribute('aria-pressed', k === j); });
    const a = box.querySelector('.ha'); a.hidden = false;
    const v = q.first === q.r ? G.t('right') : G.t('notQuiteIs', esc(q_(q.o[q.r] || '')));
    const f = j !== q.first ? ` <span class="hf">${esc(G.t('firstAnswer', q_(q.o[q.first])))}</span>` : '';
    a.innerHTML = `<span class="tag rec">${G.t('recorded')}</span> <b>${v}</b> ${esc(q.a())}${f}`;
    box.querySelector('.hl').hidden = false;
  };
  $('hook').addEventListener('click', e => { const b = e.target.closest('.hopts .btn'); if (b) show(b.closest('.hq'), +b.dataset.j); });
  $('hook').querySelectorAll('.hq').forEach(box => { const k = G.store('hook.' + box.dataset.i); if (typeof k === 'number') safe(() => show(box, k)); });
});
}
