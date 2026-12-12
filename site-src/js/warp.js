/* Chapter 2, Inside a warp: divergence simulator, mask stack, shuffle butterfly,
   ballot, recorded divergence run and the live warp-width bench. */
{
const {$, esc, nf, safe, RM, seg, rec, recMeta, gpu, timeIt, pass, bars, store, lang} = G;
const RU = lang === 'ru';
const S_ = RU ? {
  sc: ['Без ветвлений', 'if (lane < 16)', 'if (lane % 2 == 0)', 'if по номеру варпа', 'По данным', 'Цикл разной длины', 'Вложенные if'],
  t: ['Все 32 потока выполняют каждую инструкцию: 4 шага, вся работа полезная.',
      'Половина потоков в then, половина в else. Варп проходит обе ветки по очереди: каждому потоку нужно 6 инструкций, а варп выдаёт 9.',
      'Цена та же, что при lane < 16: варпу всё равно, как разделились потоки. Важно лишь, что внутри варпа есть обе ветки.',
      'Условие одинаково для всех 32 потоков варпа, поэтому расхождения нет: одна ветка выполняется, другая пропускается целиком. Главный приём: делить работу по границам варпов.',
      '', '', 'Три пути — три прохода подряд. Каждый уровень вложенности снова делит дорожки.'],
  k: ['инструкций выдал варп', 'нужно одному потоку в среднем', 'дорожек работало', 'цена расхождения'],
  data1: (p) => `Положительных чисел ${p} из 32. Пока в варпе есть оба знака, он проходит обе ветки — неважно, ${p} их или 1. Сдвиньте ползунок к 0% или к 100%.`,
  data0: 'Все числа варпа одного знака, расхождения нет: выполняется одна ветка. Достаточно одного числа другого знака, чтобы варп прошёл обе.',
  loop: (M, av) => `Варп крутит цикл, пока не закончит последний поток: ${M} итераций, хотя в среднем потоку нужно ${av}. Закончившие потоки выключены маской и ждут.`,
  warpSel: 'Какой варп смотрим', warps: ['варп 0', 'варп 1'], neg: 'Доля отрицательных чисел', other: 'Другие данные', iters: 'Сколько итераций у потоков',
  imodes: ['все по 8', 'случайно 1–16', 'один 16, остальные 1'], lane: 'поток',
  stack: [['до if', 'все 32'], ['условие', '0x0000FFFF'], ['ветка then', '0x0000FFFF'], ['ветка else', '0xFFFF0000'], ['после }', 'все 32']],
  shStart: 'старт', shL0: '32 потока, у каждого одно число', shL: (s, o) => `Шаг ${s} из 5: обмен на расстоянии ${o}`,
  shT: s => `Сумма всех 32 чисел — ${s}. Каждый шаг — одна инструкция shuffle и одно сложение во всех потоках сразу.`,
  shX: v => `Готово: у всех 32 потоков ${v}. Пять шагов, ни одного обращения к памяти.`,
  shD: v => `Готово: у потока 0 сумма ${v}. У остальных — частичные суммы, они не нужны.`,
  shM: ['xor: сумма у всех', 'down: сумма у потока 0'], step: 'Шаг', play: 'Проиграть', pause: 'Пауза', reset: 'Сброс',
  ballotThreads: 'потоков',
  recL: 'Время ядра в зависимости от G', recCap: (g, x) => `Ступенька на G = ${g}: с этого G каждый варп целиком идёт в одну ветку. При G = 1 ядро в ${x} раза медленнее.`,
  liveL: n => `Ваша видеокарта: ${n}`, modelL: 'Модель видеокарты с варпом 32, не замер', run: 'Запустить замер', measuring: (g, i, n) => `<b>Идёт замер:</b> G = ${g}, ${i} из ${n}…`,
  done: n => `<b>Готово.</b> Замер на: ${n}. Результат сохранён в этом браузере.`, broke: '<b>Замер прервался:</b> ',
  knee: 'ступенька', slow: 'медленнее при G = 1', sg: 'ширина варпа по данным браузера', ms: 'мс',
  liveCap: (g, sg) => `Ступенька на G = ${g} — ширина варпа вашей видеокарты, найденная по времени.` + (sg && sg !== g ? ` Браузер сообщает ${sg}: драйвер мог выбрать ширину сам или иначе скомпилировать ветки.` : ''),
} : {
  sc: ['No branch', 'if (lane < 16)', 'if (lane % 2 == 0)', 'if by warp number', 'By data', 'Loop of varying length', 'Nested if'],
  t: ['All 32 threads execute every instruction: 4 steps, all of them useful.',
      'Half the threads take then, half take else. The warp walks both branches in turn: each thread needs 6 instructions, the warp issues 9.',
      'Exactly the cost of lane < 16: the warp does not care how the threads split, only that both branches occur inside it.',
      'The condition is the same for all 32 threads of the warp, so nothing diverges: one branch runs, the other is skipped whole. This is the main trick: split work along warp boundaries.',
      '', '', 'Three paths, three passes one after another. Each level of nesting splits the lanes again.'],
  k: ['instructions issued by the warp', 'needed by one thread, on average', 'of lanes did work', 'cost of divergence'],
  data1: p => `${p} of 32 numbers are positive. While both signs occur in the warp, it walks both branches, whether there are ${p} of one sign or just 1. Move the slider to 0% or 100%.`,
  data0: 'Every number in the warp has the same sign, so nothing diverges: one branch runs. A single number of the other sign is enough to make the warp walk both.',
  loop: (M, av) => `The warp keeps looping until its last thread is done: ${M} iterations, though a thread needs ${av} on average. Finished threads are masked off and wait.`,
  warpSel: 'Which warp', warps: ['warp 0', 'warp 1'], neg: 'Share of negative numbers', other: 'Other data', iters: 'Iterations per thread',
  imodes: ['all 8', 'random 1–16', 'one 16, the rest 1'], lane: 'thread',
  stack: [['before if', 'all 32'], ['condition', '0x0000FFFF'], ['then branch', '0x0000FFFF'], ['else branch', '0xFFFF0000'], ['after }', 'all 32']],
  shStart: 'start', shL0: '32 threads, one number each', shL: (s, o) => `Step ${s} of 5: exchange at distance ${o}`,
  shT: s => `The sum of all 32 numbers is ${s}. Each step is one shuffle and one add, in all threads at once.`,
  shX: v => `Done: all 32 threads hold ${v}. Five steps, no memory access.`,
  shD: v => `Done: thread 0 holds the sum, ${v}. The others hold partial sums nobody needs.`,
  shM: ['xor: sum in every thread', 'down: sum in thread 0'], step: 'Step', play: 'Play', pause: 'Pause', reset: 'Reset',
  ballotThreads: 'threads',
  recL: 'Kernel time against G', recCap: (g, x) => `The step is at G = ${g}: from there on every warp takes one branch whole. At G = 1 the kernel is ${x} times slower.`,
  liveL: n => `Your GPU: ${n}`, modelL: 'Model of a GPU with 32-wide warps, not a measurement', run: 'Run the measurement', measuring: (g, i, n) => `<b>Measuring:</b> G = ${g}, ${i} of ${n}…`,
  done: n => `<b>Done.</b> Measured on: ${n}. The result is saved in this browser.`, broke: '<b>The measurement stopped:</b> ',
  knee: 'the step', slow: 'slower at G = 1', sg: 'warp width reported by the browser', ms: 'ms',
  liveCap: (g, sg) => `The step at G = ${g} is your GPU's warp width, found from timing alone.` + (sg && sg !== g ? ` The browser reports ${sg}: the driver may pick the width itself or compile the branches differently.` : ''),
};

const L32 = Array.from({length: 32}, (_, l) => l), ALL = L32.map(() => true);
const KC = {a: 'var(--cu)', b: 'var(--te)', c: 'var(--au)', d: 'var(--vi)'};

/* ---------- divergence simulator ---------- */
let seed = 12345; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
const D = {p: 50, data: L32.map(() => rnd()), steps: L32.map(() => 1 + Math.floor(rnd() * 16)), nmode: 1, warp: 0};
const roll = () => { seed = (Date.now() % 100000) + 11; D.data = L32.map(() => rnd()); D.steps = L32.map(() => 1 + Math.floor(rnd() * 16)); };
const xv = l => D.data[l] < D.p / 100 ? -(1 + Math.round(D.data[l] * 9)) : 1 + Math.round((1 - D.data[l]) * 9);
const nOf = l => D.nmode === 0 ? 8 : D.nmode === 1 ? D.steps[l] : (l === 13 ? 16 : 1);
const ifelse = (r, cond, a, b) => { const ma = L32.map(cond), mb = ma.map(v => !v); a.forEach(k => r(k, ma)); b.forEach(k => r(k, mb)); };
const BR3 = [['float x = in[i];', 'c'], ['if (COND) {', 'c'], ['    x = x * x;', 'a'], ['    x = x + 1.0f;', 'a'], ['    x = sqrtf(x);', 'a'], ['} else {', ''], ['    x = x * 0.5f;', 'b'], ['    x = x - 1.0f;', 'b'], ['    x = expf(x);', 'b'], ['}', ''], ['out[i] = x;', 'c']];
const br = c => BR3.map(([s, k]) => [s.replace('COND', c), k]);
const SC = [
  {code: [['float x = in[i];', 'c'], ['float y = x * 2.0f;', 'c'], ['y = y + 1.0f;', 'c'], ['out[i] = y;', 'c']], run: r => [0, 1, 2, 3].forEach(k => r(k, ALL))},
  {code: br('lane < 16'), run: r => { r(0, ALL); r(1, ALL); ifelse(r, l => l < 16, [2, 3, 4], [6, 7, 8]); r(10, ALL); }},
  {code: br('lane % 2 == 0'), run: r => { r(0, ALL); r(1, ALL); ifelse(r, l => l % 2 === 0, [2, 3, 4], [6, 7, 8]); r(10, ALL); }},
  {code: br('warp % 2 == 0'), run: r => { r(0, ALL); r(1, ALL); ifelse(r, () => D.warp % 2 === 0, [2, 3, 4], [6, 7, 8]); r(10, ALL); }},
  {code: [['float x = in[i];', 'c'], ['if (x > 0.0f) {', 'c'], ['    x = sqrtf(x);', 'a'], ['    x = x * 2.0f;', 'a'], ['} else {', ''], ['    x = -x;', 'b'], ['    x = logf(x + 1.0f);', 'b'], ['}', ''], ['out[i] = x;', 'c']],
   run: r => { r(0, ALL); r(1, ALL); ifelse(r, l => xv(l) > 0, [2, 3], [5, 6]); r(8, ALL); }},
  {code: [['int n = steps[i];', 'c'], ['float x = in[i];', 'c'], ['while (n > 0) {', 'c'], ['    x = x * a + b;', 'a'], ['    n = n - 1;', 'a'], ['}', ''], ['out[i] = x;', 'c']],
   run: r => { r(0, ALL); r(1, ALL); const N = L32.map(nOf), M = Math.max(...N); for (let k = 1; k <= M + 1; k++) { r(2, L32.map(l => N[l] >= k - 1)); if (k <= M) { const m = L32.map(l => N[l] >= k); r(3, m); r(4, m); } } r(6, ALL); }},
  {code: [['float x = in[i];', 'c'], ['if (lane < 16) {', 'c'], ['    if (lane < 8) {', 'a'], ['        x = x * x;', 'd'], ['    } else {', ''], ['        x = x + 1.0f;', 'a'], ['    }', ''], ['} else {', ''], ['    x = sqrtf(x);', 'b'], ['}', ''], ['out[i] = x;', 'c']],
   run: r => { r(0, ALL); r(1, ALL); r(2, L32.map(l => l < 16)); r(3, L32.map(l => l < 8)); r(5, L32.map(l => l >= 8 && l < 16)); r(8, L32.map(l => l >= 16)); r(10, ALL); }},
];
const S = {i: 1, hl: -1};
const trace = () => { const t = []; SC[S.i].run((ln, m) => { if (m.some(Boolean)) t.push({ln, m: m.slice()}); }); return t; };
const hl = ln => { S.hl = ln; document.querySelectorAll('#sC div,#sR .tr').forEach(e => e.classList.toggle('hl', +e.dataset.ln === ln)); };
function drawSim() {
  const sc = SC[S.i], t = trace(), cnt = sc.code.map(() => 0);
  t.forEach(s => cnt[s.ln]++);
  $('sC').innerHTML = sc.code.map((c, k) => `<div class="k-${c[1] || 'n'}" data-ln="${k}"><span>${k + 1}</span><span class="x">${cnt[k] ? '×' + cnt[k] : ''}</span><span>${esc(c[0])}</span></div>`).join('');
  const act = t.reduce((a, s) => a + s.m.filter(Boolean).length, 0), eff = act / (t.length * 32), mean = act / 32;
  $('sK').innerHTML = [[nf(t.length), S_.k[0]], [nf(mean, mean % 1 ? 1 : 0), S_.k[1]], [nf(eff * 100) + '%', S_.k[2]], ['×' + nf(t.length / mean, 1), S_.k[3]]].map(a => `<div><b>${a[0]}</b>${a[1]}</div>`).join('');
  const rh = t.length > 40 ? 8 : t.length > 24 ? 11 : 16;
  $('sR').innerHTML = t.map(s => { const k = sc.code[s.ln][1] || 'c'; return `<div class="tr" data-ln="${s.ln}"><span>${s.ln + 1}</span><div class="tc" style="--rh:${rh}px">${s.m.map(v => v ? `<i style="background:${KC[k]}"></i>` : '<i class="x"></i>').join('')}</div></div>`; }).join('');
  const showD = S.i === 4 || S.i === 5;
  $('sDw').hidden = !showD;
  if (S.i === 4) { $('sDl').textContent = 'x'; $('sD').innerHTML = L32.map(l => { const v = xv(l); return `<i style="background:${v > 0 ? 'var(--cu)' : 'var(--te)'}" title="${S_.lane} ${l}: x = ${v}">${v}</i>`; }).join(''); }
  if (S.i === 5) { $('sDl').textContent = 'n'; $('sD').innerHTML = L32.map(l => { const n = nOf(l); return `<i style="background:color-mix(in srgb,var(--cu) ${20 + n * 5}%,var(--off));color:var(--ink)" title="${S_.lane} ${l}: n = ${n}">${n}</i>`; }).join(''); }
  let txt = S_.t[S.i];
  if (S.i === 4) { const pos = L32.filter(l => xv(l) > 0).length; txt = pos === 0 || pos === 32 ? S_.data0 : S_.data1(pos); }
  if (S.i === 5) { const N = L32.map(nOf); txt = S_.loop(Math.max(...N), nf(N.reduce((a, b) => a + b, 0) / 32, 1)); }
  $('sT').textContent = txt;
  hl(S.hl);
}
function drawCtl() {
  const x = $('sX');
  if (S.i === 3) { x.innerHTML = `<div class="lbl">${S_.warpSel}</div><div id="xW"></div>`; seg($('xW'), S_.warps, D.warp, i => { D.warp = i; drawSim(); }); }
  else if (S.i === 4) {
    x.innerHTML = `<label class="lbl" for="xP" style="display:flex;justify-content:space-between"><span>${S_.neg}</span><b id="xPv" class="num" style="color:var(--ink)">${D.p}%</b></label><input type="range" id="xP" min="0" max="100" step="5" value="${D.p}"><div class="row"><button class="btn" id="xR">${S_.other}</button></div>`;
    $('xP').addEventListener('input', e => { D.p = +e.target.value; $('xPv').textContent = D.p + '%'; drawSim(); });
    $('xR').addEventListener('click', () => { roll(); drawSim(); });
  } else if (S.i === 5) {
    x.innerHTML = `<div class="lbl">${S_.iters}</div><div id="xN"></div><div class="row"><button class="btn" id="xR">${S_.other}</button></div>`;
    seg($('xN'), S_.imodes, D.nmode, i => { D.nmode = i; drawSim(); });
    $('xR').addEventListener('click', () => { roll(); drawSim(); });
  } else x.innerHTML = '';
}
['sC', 'sR'].forEach(id => { $(id).addEventListener('mouseover', e => { const d = e.target.closest('[data-ln]'); if (d) hl(+d.dataset.ln); }); $(id).addEventListener('mouseleave', () => hl(-1)); });
seg($('sN'), S_.sc.map(esc), S.i, i => { S.i = i; S.hl = -1; drawCtl(); drawSim(); });
$('sH').innerHTML = L32.map(l => `<span>${l % 8 === 0 || l === 31 ? l : ''}</span>`).join('');
safe(() => { drawCtl(); drawSim(); });

/* ---------- mask stack ---------- */
safe(() => {
  const fs = [() => true, l => l < 16, l => l < 16, l => l >= 16, () => true];
  $('mS').innerHTML = S_.stack.map((r, k) => `<div><span>${r[0]}<br><b>${r[1]}</b></span><div class="bits">${L32.map(l => `<i class="${fs[k](l) ? 'on' : ''}"></i>`).join('')}</div></div>`).join('');
});

/* ---------- shuffle butterfly ---------- */
const F = {mode: 0, step: 0, tm: null};
const V0 = L32.map(l => (l * 7 + 3) % 10);
const fVals = () => { const rows = [V0.slice()]; for (let k = 1; k <= 5; k++) { const o = 16 >> (k - 1), p = rows[k - 1]; rows.push(L32.map(l => F.mode === 0 ? p[l] + p[l ^ o] : p[l] + (l + o < 32 ? p[l + o] : p[l]))); } return rows; };
function drawShfl() {
  const s = $('fG'), W = s.clientWidth, H = s.clientHeight; if (!W || !H) return;
  const rows = fVals(), ml = W < 520 ? 40 : 52, cw = (W - ml - 6) / 32, rhh = (H - 20) / 6, bw = Math.max(3, cw - 2), bh = Math.min(26, rhh * .5), showN = cw >= 17;
  const X = l => ml + l * cw + cw / 2, Y = k => 10 + k * rhh + rhh / 2;
  let g = '';
  for (let k = 0; k <= 5; k++) {
    g += `<text class="ax" x="2" y="${Y(k) + 4}">${k === 0 ? S_.shStart : '+' + (16 >> (k - 1))}</text>`;
    if (k > 0 && k <= F.step) { const o = 16 >> (k - 1); for (let l = 0; l < 32; l++) { const src = F.mode === 0 ? l ^ o : l + o; if (src < 32) g += `<line x1="${X(src)}" y1="${Y(k - 1) + bh / 2}" x2="${X(l)}" y2="${Y(k) - bh / 2}" stroke="${k === F.step ? 'var(--cu)' : 'var(--ln)'}" stroke-width="${k === F.step ? 1.4 : 1}"/>`; } }
    for (let l = 0; l < 32; l++) {
      const vis = k <= F.step, fin = k === 5 && vis && (F.mode === 0 || l === 0);
      g += `<rect x="${X(l) - bw / 2}" y="${Y(k) - bh / 2}" width="${bw}" height="${bh}" rx="2" fill="${!vis ? 'var(--off)' : fin ? 'var(--te)' : k === F.step ? 'color-mix(in srgb,var(--cu) 28%,var(--s2))' : 'var(--s1)'}" stroke="var(--ln)"/>`;
      if (vis && showN) g += `<text x="${X(l)}" y="${Y(k) + 4}" text-anchor="middle" style="font:600 ${cw > 24 ? 12 : 10}px 'IBM Plex Mono',monospace;fill:${fin ? 'var(--on)' : 'var(--ink)'}">${rows[k][l]}</text>`;
    }
  }
  s.innerHTML = g;
  const sum = V0.reduce((a, b) => a + b, 0);
  $('fL').textContent = F.step === 0 ? S_.shL0 : S_.shL(F.step, 16 >> (F.step - 1));
  $('fT').textContent = F.step < 5 ? S_.shT(sum) : F.mode === 0 ? S_.shX(rows[5][0]) : S_.shD(rows[5][0]);
}
const fStop = () => { clearInterval(F.tm); F.tm = null; $('fP').textContent = S_.play; };
$('fS').textContent = S_.step; $('fP').textContent = S_.play; $('fR').textContent = S_.reset;
$('fS').addEventListener('click', () => { fStop(); F.step = Math.min(5, F.step + 1); drawShfl(); });
$('fR').addEventListener('click', () => { fStop(); F.step = 0; drawShfl(); });
$('fP').addEventListener('click', () => {
  if (F.tm) { fStop(); return; }
  if (F.step >= 5) F.step = 0;
  if (RM) { F.step = 5; drawShfl(); return; }
  $('fP').textContent = S_.pause;
  F.tm = setInterval(() => { F.step++; drawShfl(); if (F.step >= 5) fStop(); }, 900);
  drawShfl();
});
const FC = [document.querySelector('#fC0'), document.querySelector('#fC1')];
seg($('fM'), S_.shM, 0, i => { F.mode = i; FC.forEach((c, j) => c.hidden = j !== i); drawShfl(); });
const roF = new ResizeObserver(() => safe(drawShfl)); roF.observe($('fF'));

/* ---------- ballot ---------- */
const VP = [['v > 4', v => v > 4], [RU ? 'v чётное' : 'v is even', v => v % 2 === 0], ['lane < 8', (v, l) => l < 8], ['v ≥ 0', v => v >= 0]];
function drawVote(i) {
  const f = VP[i][1], b = L32.map(l => f(V0[l], l));
  let m = 0; b.forEach((v, l) => { if (v) m += 2 ** l; });
  $('vB').innerHTML = b.map((v, l) => `<i class="${v ? 'on' : ''}" title="${S_.lane} ${l}, v = ${V0[l]}">${V0[l]}</i>`).join('');
  const c = b.filter(Boolean).length;
  $('vO').innerHTML = `__ballot_sync(…, ${esc(VP[i][0])}) = <b>0x${m.toString(16).toUpperCase().padStart(8, '0')}</b><br>__popc(mask) = <b>${c}</b> ${S_.ballotThreads}<br>__any_sync = <b>${c > 0}</b>, __all_sync = <b>${c === 32}</b>`;
}
seg($('vP'), VP.map(v => esc(v[0])), 0, drawVote);
safe(() => drawVote(0));

/* ---------- recorded run: kernel time against G ---------- */
safe(() => {
  const r = rec('02-warp_divergence', 'group'), meta = recMeta('02-warp_divergence');
  if (!r) return;
  const mn = Math.min(...r.map(p => p.ms)), knee = r.find(p => p.ms < mn * 1.35);
  bars($('rB'), r.map(p => ({label: 'G = ' + p.g, value: p.ms, cls: p.ms < mn * 1.35 ? 'lo' : '', text: nf(p.ms, 2) + ' ' + S_.ms})));
  $('rL').innerHTML = `<span class="tag rec">${G.t('recorded')}</span> ${S_.recL} · ${esc(meta.device)}`;
  $('rT').textContent = S_.recCap(knee.g, nf(r[0].ms / mn, 2));
  const sp = rec('02-warp_divergence', 'split');
  if (sp) $('rS').innerHTML = sp.map(p => `<div><b>${nf(p.ms, 2)} ${S_.ms}</b>${esc(p.split)}</div>`).join('');
});

/* ---------- live bench: find the warp width ---------- */
const WGS = 256, ITERS = 4096, NT = 1 << 22, GS = [1, 2, 4, 8, 16, 32, 64, 128];
const KERNEL = $('bK').textContent.replace('@workgroup_size(256)', `@workgroup_size(${WGS})`);
const B = {g: null, res: store('warp.res'), busy: false, sg: 0};
function drawBench() {
  const mine = B.res && B.res.pts, pts = mine ? B.res.pts : GS.map(g => ({g, t: g < 32 ? 2 : 1}));
  const mn = Math.min(...pts.map(p => p.t)), knee = pts.find(p => p.t < mn * 1.35);
  $('bL').innerHTML = mine ? `<span class="tag live">${G.t('live')}</span> ${S_.liveL(esc(B.res.name))}` : `<span class="tag mod">${G.t('model')}</span> ${S_.modelL}`;
  bars($('bB'), pts.map(p => ({label: 'G = ' + p.g, value: p.t, cls: mine ? (p.t < mn * 1.35 ? 'lo' : '') : 'md', text: mine ? nf(p.t * 1e3, p.t < .01 ? 2 : 1) + ' ' + S_.ms : '×' + nf(p.t / mn, 0)})));
  $('bKV').innerHTML = [[`G = ${knee.g}`, S_.knee], ['×' + nf(pts[0].t / mn, 2), S_.slow], [B.sg ? String(B.sg) : '—', S_.sg]].map(a => `<div><b>${a[0]}</b>${a[1]}</div>`).join('');
  $('bT').textContent = mine ? S_.liveCap(knee.g, B.sg) : '';
}
async function initBench() {
  const g = await gpu($('bSt'));
  if (!g) return;
  const inf = g.info;
  B.sg = inf.subgroupMinSize && inf.subgroupMinSize === inf.subgroupMaxSize ? inf.subgroupMinSize : 0;
  const pipe = g.dev.createComputePipeline({layout: 'auto', compute: {module: g.dev.createShaderModule({code: KERNEL}), entryPoint: 'main'}});
  B.g = {...g, pipe, short: inf.description || inf.vendor || g.name};
  $('bRun').disabled = false; drawBench();
}
async function runBench() {
  if (!B.g || B.busy) return;
  B.busy = true; $('bRun').disabled = true;
  const {dev, pipe} = B.g;
  const buf = dev.createBuffer({size: NT * 4, usage: GPUBufferUsage.STORAGE});
  const ub = dev.createBuffer({size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST});
  const bg = dev.createBindGroup({layout: pipe.getBindGroupLayout(0), entries: [{binding: 0, resource: {buffer: buf}}, {binding: 1, resource: {buffer: ub}}]});
  const pts = [];
  try {
    for (let i = 0; i < GS.length; i++) {
      $('bSt').innerHTML = S_.measuring(GS[i], i + 1, GS.length);
      dev.queue.writeBuffer(ub, 0, new Uint32Array([GS[i], ITERS, 0, 0]));
      pts.push({g: GS[i], t: await timeIt(dev, pass(pipe, bg, NT / WGS))});
      $('bPr').style.width = ((i + 1) / GS.length * 100) + '%';
      B.res = {pts: pts.slice(), name: B.g.short}; drawBench();
    }
    store('warp.res', B.res);
    $('bSt').innerHTML = S_.done(esc(B.g.short));
  } catch (e) { $('bSt').innerHTML = S_.broke + esc(e.message || e); }
  buf.destroy(); ub.destroy(); B.busy = false; $('bRun').disabled = !B.g;
}
$('bRun').textContent = S_.run;
$('bRun').addEventListener('click', runBench);
safe(drawBench);
initBench();
}
