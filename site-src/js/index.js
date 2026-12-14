/* Landing page: the chapter die and the four-question prediction grid answered by recorded runs. */
{
const {$, esc, nf, safe, rec, recMeta, lang} = G;
const RU = lang === 'ru';
const CH = window.CHAPTERS || [];

/* the die: chapter tiles laid out as SMs around an L2 strip, memory pads at the edges */
safe(() => {
  const tile = c => `<a class="sm${c.new ? ' nw' : ''}" href="${c.slug}.html"><span class="n">${c.n}</span><span class="t">${esc(c[lang][0])}</span></a>`;
  const extra = [['exercises.html', '✓', RU ? 'Упражнения' : 'Exercises'], ['glossary.html', 'Aa', RU ? 'Словарь' : 'Glossary'], ['instructors.html', '¶', RU ? 'Преподавателям' : 'Instructors']]
    .map(([h, n, t]) => `<a class="sm ex" href="${h}"><span class="n">${n}</span><span class="t">${t}</span></a>`).join('');
  const pads = n => Array.from({length: n}, () => '<i></i>').join('');
  $('die').innerHTML = `<div class="pads h">${pads(22)}</div><div class="core"><div class="gpc">${CH.slice(0, 8).map(tile).join('')}</div><div class="l2" aria-hidden="true"><span>L2</span></div><div class="gpc">${CH.slice(8).map(tile).join('')}${extra}</div></div><div class="pads h">${pads(22)}</div>`;
});

/* four predictions, each answered from window.REC */
const div = rec('02-warp_divergence', 'split'), str = rec('03-coalescing_stride', 'stride'),
      mm = rec('06-matmul_matmul', 'kernels'), cnt = rec('13-races_races', 'counter');
const by = (rows, k, v) => rows && rows.find(r => r[k] === v);
/* the option whose value is closest to x on a log scale: the right answer comes from the record */
const nearest = (x, vals) => vals.reduce((b, v, i) => Math.abs(Math.log(x / v)) < Math.abs(Math.log(x / vals[b])) ? i : b, 0);
const Q = [
  {ch: 'warp', q: RU ? 'Один поток из 32 идёт в другую ветку. Насколько медленнее, чем без ветвления?' : 'One thread in 32 takes the other branch. How much slower than no branch at all?',
   o: RU ? ['почти так же', 'примерно на 3% медленнее', 'примерно вдвое медленнее'] : ['about the same', 'about 3% slower', 'about twice as slow'],
   pick: () => { const x = by(div, 'split', '31:1'), y = by(div, 'split', '32:0'); return x && y ? nearest(x.ms / y.ms, [1, 1.03, 2]) : -1; },
   a: () => { const x = by(div, 'split', '31:1'), y = by(div, 'split', '32:0'); return x && y ? (RU ? `${nf(x.ms, 2)} мс против ${nf(y.ms, 2)} мс: ×${nf(x.ms / y.ms, 2)}.` : `${nf(x.ms, 2)} ms against ${nf(y.ms, 2)} ms: ×${nf(x.ms / y.ms, 2)}.`) : ''; }},
  {ch: 'memory', q: RU ? 'Соседние потоки читают через одно число (шаг 2) вместо подряд. Сколько остаётся от пропускной способности?' : 'Neighbouring threads read every other number (stride 2) instead of consecutive ones. How much bandwidth is left?',
   o: RU ? ['почти вся', 'от половины до трёх четвертей', 'около 1/32'] : ['nearly all of it', 'between a half and three quarters', 'about 1/32'],
   pick: () => { const x = by(str, 'stride', 1), y = by(str, 'stride', 2); if (!x || !y) return -1; const f = y.gbps / x.gbps; return f > .85 ? 0 : f >= .4 ? 1 : 2; },
   a: () => { const x = by(str, 'stride', 1), y = by(str, 'stride', 2); return x && y ? (RU ? `${nf(y.gbps)} ГБ/с против ${nf(x.gbps)} ГБ/с: ${nf(y.gbps / x.gbps * 100)}%.` : `${nf(y.gbps)} GB/s against ${nf(x.gbps)} GB/s: ${nf(y.gbps / x.gbps * 100)}%.`) : ''; }},
  {ch: 'matmul', q: RU ? 'Наивное ядро умножения матриц 2048 × 2048 против cuBLAS на той же видеокарте. Во сколько раз медленнее?' : 'A naive 2048 × 2048 matrix-multiply kernel against cuBLAS on the same GPU. How many times slower?',
   o: RU ? ['в 2 раза', 'в 10 раз', 'в 50 раз'] : ['2 times', '10 times', '50 times'],
   pick: () => { const x = by(mm, 'kernel', 'naive'), y = by(mm, 'kernel', 'cublas'); return x && y ? nearest(x.ms / y.ms, [2, 10, 50]) : -1; },
   a: () => { const x = by(mm, 'kernel', 'naive'), y = by(mm, 'kernel', 'cublas'); return x && y ? (RU ? `${nf(x.ms, 1)} мс против ${nf(y.ms, 2)} мс: в ${nf(x.ms / y.ms)} раз.` : `${nf(x.ms, 1)} ms against ${nf(y.ms, 2)} ms: ${nf(x.ms / y.ms)} times.`) : ''; }},
  {ch: 'races', q: RU ? 'Миллион потоков делают counter += 1 без атомарных операций. Результат не определён и меняется от запуска к запуску. Где он оказался в записанных прогонах?' : 'A million threads do counter += 1 without atomics. The result is undefined and differs from run to run. Where did it land in the recorded runs?',
   o: RU ? ['1 048 576 или почти: столкновения редки', 'сотни тысяч: теряется часть', 'несколько десятков: теряется почти всё'] : ['1,048,576 or nearly: collisions are rare', 'hundreds of thousands: some are lost', 'a few dozen: nearly all are lost'],
   pick: () => { const p = cnt && cnt.filter(r => r.variant === 'plain'); if (!p || !p.length) return -1; const hi = Math.max(...p.map(r => r.result)); return hi > p[0].threads * .99 ? 0 : hi > p[0].threads / 100 ? 1 : 2; },
   a: () => { const p = cnt && cnt.filter(r => r.variant === 'plain').map(r => nf(r.result)); return p ? (RU ? `В пяти запусках: ${p.join(', ')}.` : `In five runs: ${p.join(', ')}.`) : ''; }},
];
safe(() => {
  const m = recMeta('02-warp_divergence');
  $('hookDev').textContent = m ? m.device : '';
  $('hook').innerHTML = Q.map((q, i) => `<div class="hq" data-i="${i}"><p>${esc(q.q)}</p><div class="hopts">${q.o.map((o, j) => `<button class="btn" data-j="${j}">${esc(o)}</button>`).join('')}</div><p class="ha" hidden></p><a class="hl" href="${q.ch}.html" hidden>${RU ? 'Почему — в главе' : 'Why: chapter'} ${CH.find(c => c.slug === q.ch)?.n ?? ''} →</a></div>`).join('');
  $('hook').addEventListener('click', e => {
    const b = e.target.closest('.hopts .btn'); if (!b) return;
    const box = b.closest('.hq'), q = Q[+box.dataset.i], j = +b.dataset.j; q.r = q.pick();
    box.querySelectorAll('.hopts .btn').forEach((x, k) => { x.classList.toggle('right', k === q.r); x.classList.toggle('wrong', k === j && j !== q.r); x.classList.toggle('on', k === j); });
    const a = box.querySelector('.ha'); a.hidden = false;
    a.innerHTML = `<span class="tag rec">${G.t('recorded')}</span> <b>${j === q.r ? G.t('right') : G.t('notQuite')}</b> ${esc(q.a())}`;
    box.querySelector('.hl').hidden = false;
  });
});
}
