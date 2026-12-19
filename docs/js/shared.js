/* Chapter 4, Shared memory and banks: bank simulator, passes-per-stride model, barrier timeline,
   recorded stride and transpose runs, and the live transpose bench. */
{
const {$, esc, nf, safe, seg, rec, recMeta, gpu, timeIt, bars, store, lang, pl} = G;
const RU = lang === 'ru';
const S_ = RU ? {
  pats: [['tile[3][lane]', 'строка тайла 32 × 32'], ['tile[lane][5]', 'столбец тайла 32 × 32'], ['tile[lane][5], дополнение +1', 'столбец тайла 32 × 33'],
         ['tile[lane][5 ^ lane]', 'столбец тайла с перестановкой (swizzle)'], ['s[lane * stride]', s => `шаг ${s} ${pl(s, 'слово', 'слова', 'слов')}`], ['s[lane / 2]', 'по два потока на слово'], ['s[0]', 'одно слово на всех']],
  tabs: ['строка', 'столбец', 'столбец, дополнение +1', 'столбец, swizzle', 's[lane * stride]', 's[lane / 2]', 's[0]'],
  txt: ['Соседние потоки читают соседние слова, каждое в своём банке, и все 32 слова приходят за один проход.',
        'Слова одного столбца отстоят друг от друга на 32 и все попадают в банк 5, поэтому запрос выполняется за 32 прохода подряд. Это 32-кратный конфликт банков.',
        'Лишний столбец сдвигает каждую строку на один банк. Тот же столбец теперь лежит в 32 разных банках и читается за один проход. Цена — 3% лишней памяти.',
        'Вместо дополнения индекс столбца объединяется по XOR с номером строки: элемент (r, c) лежит на месте (r, c ^ r). И строки, и столбцы распределяются по всем банкам, лишней памяти не нужно.',
        null,
        'Два потока, которые читают одно и то же слово, не конфликтуют. Банк выдаёт слово обоим за один проход (multicast).',
        'Все потоки читают одно слово, и банк раздаёт его всем за один проход (broadcast).'],
  stride: (s, g) => g === 1 ? `Шаг ${s} нечётный: lane · ${s} mod 32 перебирает все 32 банка. Запрос занимает один проход, каким бы большим ни был шаг.`
    : `Шаг ${s}: НОД(${s}, 32) = ${g}, поэтому в работе только ${32 / g} ${pl(32 / g, 'банк', 'банка', 'банков')}, по ${g} ${pl(g, 'поток', 'потока', 'потоков')} в каждом. ${g} ${pl(g, 'проход', 'прохода', 'проходов')}.`,
  strideQ: s => `Шаг ${s}. Число проходов и скорость появятся после ответа на вопрос «Предскажите» ниже.`,
  hi: (a, l, k) => `слово ${a}, поток ${l}, проход ${k}`,
  kv: ['проходов', 'конфликт банков', 'скорости разделяемой памяти', n => pl(n, 'банк занят', 'банка занято', 'банков занято')], none: 'нет',
  pass: p => pl(p, 'проход', 'прохода', 'проходов'),
  cell: (a, l, k) => `слово ${a}, поток ${l}, проход ${k}`, laneT: (l, k) => `поток ${l}: проход ${k}`,
  gcT: (s, g) => `шаг ${s}: ${g} ${pl(g, 'проход', 'прохода', 'проходов')}`,
  barModes: ['без барьера', 'с барьером'], other: 'Новые случайные задержки', warp: 'варп',
  barT: ['Барьер (чёрная черта) держит каждый варп, пока последний не допишет свою часть. Все чтения верны, а платить приходится ожиданием самого медленного варпа.',
         n => `Без барьера ${n} из 8 варпов начали читать тайл раньше, чем последний варп дописал свои строки. Они прочитали старые данные, причём в каждом запуске разные, поэтому такие ошибки трудно поймать.`,
         'В этот раз все записи случайно успели раньше чтений. Порядок не гарантирован, нажмите «Новые случайные задержки».'],
  aS: ['шаг 1', 'шаг 3', 'шаг 2', 'шаг 32'], aT: x => `Шаг 32 в ${x} раза медленнее шага 1, меньше чем в 32 раза, потому что в каждой итерации есть и работа, не зависящая от шага (адрес, остаток от деления, сложение).`,
  sL: 'Время ядра в зависимости от шага, логарифмическая шкала', ms: 'мс', strideAx: 'шаг',
  sT: (a, b, t32, t1) => `Модель «постоянная часть + цена прохода», подобранная по записи методом наименьших квадратов: ${a} мс + ${b} мс на проход. Нечётные шаги лежат на уровне шага 1. Начиная с шага 2, каждая следующая степень двойки удваивает время. Шаг 32: ${t32} мс против ${t1} мс.`,
  tL: 'Транспонирование 4096 × 4096, ГБ/с (прочитано + записано)', copyN: 'копирование, замер из главы 5',
  kn: {naive: 'напрямую', tile: 'тайл 32 × 32', tile_padded: 'тайл 32 × 33'},
  tT: (a, b, c) => `Тайл ускорил транспонирование в ${a} раза, а дополнение добавило ещё ${b}%. Тайл с дополнением работает на ${c}% скорости копирования, которое двигает те же байты.`,
  aP: (b) => `В записи тайл с дополнением быстрее обычного тайла на ${b}%.`,
  ver: ['0. Копирование', '1. Напрямую', '2. Тайл 32 × 32', '3. Тайл 32 × 33', '4. Тайл со swizzle'],
  verS: ['копирование', 'напрямую', 'тайл', 'тайл + 1', 'swizzle'],
  liveL: n => `ГБ/с (прочитано + записано), ваша видеокарта: ${n}`, modelL: 'Доля скорости копирования по модели, не замер',
  run: 'Запустить замер', measuring: (v, i, n) => `<b>Идёт замер:</b> ${v}, ${i} из ${n}…`,
  done: n => `<b>Готово.</b> Замер на: ${n}. ${G.persist ? 'Результат сохранён в этом браузере.' : 'Результат хранится, пока вы не уйдёте с этой страницы.'}`, broke: '<b>Запуск прервался из-за ошибки в странице;</b> сообщение браузера: ',
  ok: 'проверено', bad: 'ошибка в результате', ofCopy: 'от копирования',
  liveT: (a, b, c) => `Версия 1 работает на ${a}% скорости копирования, тайл — на ${b}%, лучший тайл без конфликтов — на ${c}%. Разница между тайлом и тайлом без конфликтов показывает цену конфликтов банков на вашей видеокарте.`,
  modelT: 'Пунктир показывает модель, которая считает только трафик памяти видеокарты. При записи по столбцу каждое 4-байтное число перемещает целый 32-байтный сектор. Конфликты банков модель не учитывает, поэтому разница между тайлом и тайлом с дополнением на вашей видеокарте примерно и есть их цена.',
} : {
  pats: [['tile[3][lane]', 'a row of a 32 × 32 tile'], ['tile[lane][5]', 'a column of a 32 × 32 tile'], ['tile[lane][5], padded +1', 'a column of a 32 × 33 tile'],
         ['tile[lane][5 ^ lane]', 'a column of a swizzled tile'], ['s[lane * stride]', s => `a stride of ${s} ${pl(s, 'word', 'words')}`], ['s[lane / 2]', 'two lanes per word'], ['s[0]', 'one word for everyone']],
  tabs: ['row', 'column', 'column, padded +1', 'column, swizzle', 's[lane * stride]', 's[lane / 2]', 's[0]'],
  txt: ['Neighbouring lanes read neighbouring words, each in its own bank, so all 32 words come in one pass.',
        'The words of one column are 32 apart, and all of them fall into bank 5, so the request is serialised into 32 passes. This is a 32-way bank conflict.',
        'The spare column shifts every row by one bank. The same column now lies in 32 different banks and takes one pass. The price is 3% more memory.',
        'Instead of padding, the column index is XORed with the row: element (r, c) is stored at (r, c ^ r). Rows and columns both spread over all banks, with no spare memory.',
        null,
        'Two lanes that read the same word do not conflict. The bank sends the word to both in one pass (multicast).',
        'Every lane reads one word, and the bank sends it to all of them in one pass (broadcast).'],
  stride: (s, g) => g === 1 ? `Stride ${s} is odd, so lane · ${s} mod 32 runs through all 32 banks. The request takes one pass, however large the stride.`
    : `Stride ${s}: gcd(${s}, 32) = ${g}, so only ${32 / g} ${pl(32 / g, 'bank is', 'banks are')} used, ${g} lanes in each. ${g} passes.`,
  strideQ: s => `Stride ${s}. The number of passes and the speed appear once you answer the Predict below.`,
  hi: (a, l, k) => `word ${a}, lane ${l}, pass ${k}`,
  kv: ['passes', 'bank conflict', 'of shared-memory speed', n => pl(n, 'bank in use', 'banks in use')], none: 'none',
  pass: p => pl(p, 'pass', 'passes'),
  cell: (a, l, k) => `word ${a}, lane ${l}, pass ${k}`, laneT: (l, k) => `lane ${l}: pass ${k}`,
  gcT: (s, g) => `stride ${s}: ${g} pass${g === 1 ? '' : 'es'}`,
  barModes: ['no barrier', 'with a barrier'], other: 'Re-run with new random delays', warp: 'warp',
  barT: ['The barrier (black line) holds every warp until the last one has written its rows. Every read is correct, and the price is the wait for the slowest warp.',
         n => `Without a barrier, ${n} of 8 warps started reading the tile before the last warp had written its rows. They read stale data, and different data on every run, which makes bugs like this hard to catch.`,
         'This time every write happened to finish before any read. The order is not guaranteed, so press "Re-run with new random delays".'],
  aS: ['stride 1', 'stride 3', 'stride 2', 'stride 32'], aT: x => `Stride 32 is ${x} times slower than stride 1, less than 32 times, because each iteration also does work that does not depend on the stride (the address, a remainder, an add).`,
  sL: 'Kernel time against stride, logarithmic scale', ms: 'ms', strideAx: 'stride',
  sT: (a, b, t32, t1) => `Model "fixed part + cost per pass", fitted to the record by least squares: ${a} ms + ${b} ms per pass. Odd strides sit at the level of stride 1. From stride 2 on, each further power of two doubles the time. Stride 32: ${t32} ms against ${t1} ms.`,
  tL: 'Transpose of 4096 × 4096, GB/s (read + written)', copyN: 'copy, measured in chapter 5',
  kn: {naive: 'naive', tile: '32 × 32 tile', tile_padded: '32 × 33 tile'},
  tT: (a, b, c) => `The tile made the transpose ${a} times faster, and padding added another ${b}%. The padded tile runs at ${c}% of the speed of a copy, which moves the same bytes.`,
  aP: (b) => `In the record, the padded tile is ${b}% faster than the plain tile.`,
  ver: ['0. Copy', '1. Naive', '2. 32 × 32 tile', '3. 32 × 33 tile', '4. Swizzled tile'],
  verS: ['copy', 'naive', 'tile', 'tile + 1', 'swizzle'],
  liveL: n => `GB/s (read + written), your GPU: ${n}`, modelL: 'Share of copy speed in a model, not a measurement',
  run: 'Run the measurement', measuring: (v, i, n) => `<b>Measuring:</b> ${v}, ${i} of ${n}…`,
  done: n => `<b>Done.</b> Measured on: ${n}. ${G.persist ? 'The result is saved in this browser.' : 'The result is kept until you leave this page.'}`, broke: '<b>The run stopped because of an error in the page;</b> the browser\'s message: ',
  ok: 'checked', bad: 'wrong result', ofCopy: 'of copy',
  liveT: (a, b, c) => `Version 1 runs at ${a}% of copy speed, the tile at ${b}%, the best conflict-free tile at ${c}%. The gap between the tile and the conflict-free tile is what bank conflicts cost on your GPU.`,
  modelT: 'Dashed: a model that counts only device-memory traffic. A column write moves a whole 32-byte sector for each 4-byte float. The model ignores bank conflicts, so the difference between the tile and the padded tile on your GPU is roughly what they cost.',
};

const L32 = Array.from({length: 32}, (_, l) => l);
const gcd = (a, b) => b ? gcd(b, a % b) : a;
const PC = ['p0', 'p1', 'p2', 'pn'];

/* ---------- hero: bank simulator ---------- */
const H = {p: 1, s: 2, any: false};  // any: "Show anyway" pressed for the stride preset
const PF = [l => 96 + l, l => l * 32 + 5, l => l * 33 + 5, l => l * 32 + (5 ^ l), l => l * H.s, l => l >> 1, () => 0];
function drawHero() {
  const ad = L32.map(PF[H.p]), bank = {}, pass = [];
  ad.forEach((a, l) => { const b = a % 32; bank[b] = bank[b] || []; let k = bank[b].indexOf(a); if (k < 0) { bank[b].push(a); k = bank[b].length - 1; } pass[l] = k; });
  const np = Math.max(...Object.values(bank).map(v => v.length));
  const [code, desc] = S_.pats[H.p];
  $('hC').innerHTML = `${esc(H.p === 4 ? `s[lane * ${H.s}]` : code)}<span>${esc(H.p === 4 ? desc(H.s) : desc)}</span>`;
  const nb = Object.keys(bank).length;
  /* the stride preset's passes and speed answer the Predict below (how time depends on the stride): until it is
     answered they read "—" behind a note with "Show anyway", like every other gate */
  const gated = H.p === 4 && !G.answered('p-bank') && !H.any;
  $('hK').innerHTML = [[gated ? '—' : nf(np), gated ? S_.kv[0] : S_.pass(np)], [gated ? '—' : np === 1 ? S_.none : '×' + np, S_.kv[1]], [gated ? '—' : nf(100 / np, np > 8 ? 1 : 0) + '%', S_.kv[2]], [gated ? '—' : nf(nb), S_.kv[3](gated ? 5 : nb)]].map(a => `<div><b>${a[0]}</b>${a[1]}</div>`).join('');  // 32 ÷ banks in use would give the passes
  if (gated) {
    $('hT').innerHTML = `<span>${esc(S_.strideQ(H.s))}</span> <button class="btn sm" type="button" id="hAny">${esc(G.t('showAnyway'))}</button>`;
    $('hAny').onclick = () => { H.any = true; drawHero(); G.reveal($('hK')); };
  } else $('hT').textContent = H.p === 4 ? S_.stride(H.s, gcd(H.s, 32)) : S_.txt[H.p];
  $('hI').textContent = '';
  const rows = [...new Set(ad.map(a => Math.floor(a / 32)))].sort((a, b) => a - b);
  const cell = {}; ad.forEach((a, l) => { if (!(a in cell)) cell[a] = l; });
  const rh = rows.length > 20 ? 9 : rows.length > 10 ? 12 : 15;
  ['hR', 'hG'].forEach(id => $(id).style.setProperty('--rh', rh + 'px'));
  $('hR').innerHTML = rows.map(r => `<span>${rh > 9 || r % 4 === 0 ? r * 32 : ''}</span>`).join('');
  $('hG').innerHTML = rows.map(r => L32.map(b => { const a = r * 32 + b; if (!(a in cell)) return '<i></i>'; const l = cell[a], k = pass[l]; return `<i class="${PC[Math.min(3, k)]}" data-a="${a}" data-l="${l}" data-k="${k + 1}" title="${S_.cell(a, l, k + 1)}">${rh > 9 ? l : ''}</i>`; }).join('')).join('');
  $('hL').innerHTML = L32.map(l => `<i class="${PC[Math.min(3, pass[l])]}" title="${S_.laneT(l, pass[l] + 1)}"></i>`).join('');
}
/* tap or hover a cell: its word, lane and pass in a line under the grid (cell numbers vanish on phones) */
const cellInfo = e => { const c = e.target.closest('#hG i[data-a]'); if (c) $('hI').textContent = S_.hi(c.dataset.a, c.dataset.l, c.dataset.k); };
$('hG').addEventListener('click', cellInfo); $('hG').addEventListener('mouseover', cellInfo);
document.addEventListener('predicted', e => { if (e.detail === 'p-bank') safe(drawHero); });
$('hH').innerHTML = L32.map(b => `<span class="${b % 8 && b !== 31 ? 'q' : ''}">${b % 4 === 0 || b === 31 ? b : ''}</span>`).join('');
const setPat = i => { H.p = i; $('hSw').hidden = i !== 4; drawHero(); };
seg($('hP'), S_.tabs.map(esc), H.p, setPat);
$('hS').addEventListener('input', e => { H.s = +e.target.value; $('hSv').textContent = H.s; drawHero(); });
$('hSv').textContent = H.s;
safe(drawHero);

/* ---------- passes per stride (model) ---------- */
safe(() => {
  $('gC').innerHTML = Array.from({length: 33}, (_, i) => i + 1).map(s => { const g = gcd(s, 32); return `<div role="button" tabindex="0" data-s="${s}" class="${g > 1 ? 'x' : ''}" style="--k:${Math.round(10 + Math.log2(g) * 6)}%;cursor:pointer" title="${S_.gcT(s, g)}">${s}<b>${g}</b></div>`; }).join('');
  const pick = e => { const d = e.target.closest('[data-s]'); if (!d) return; H.s = +d.dataset.s; $('hS').value = H.s; $('hSv').textContent = H.s; [...$('hP').children].forEach((c, j) => { c.classList.toggle('on', j === 4); c.setAttribute('aria-pressed', j === 4); }); setPat(4); };
  $('gC').addEventListener('click', pick);
  $('gC').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(e); } });
});

/* ---------- barrier timeline (model) ---------- */
let sd = 5; const rr = () => (sd = sd * 16807 % 2147483647) / 2147483647;
const R = {bar: 0, d: []};
const newD = () => { R.d = Array.from({length: 8}, () => Math.round(rr() * 60) / 10); };
newD();
function drawBar() {
  const we = R.d.map(d => d + 2), mw = Math.max(...we);
  const rs = R.d.map((d, i) => R.bar ? mw : we[i]), tot = Math.max(...rs) + 2.4;
  let bad = 0;
  $('rW').innerHTML = R.d.map((d, i) => {
    const b = !R.bar && rs[i] < mw; if (b) bad++;
    return `<div class="wr"><span>${S_.warp} ${i}</span><div class="wb"><i class="w" style="left:${d / tot * 100}%;width:${2 / tot * 100}%"></i><i class="r${b ? ' bad' : ''}" style="left:${rs[i] / tot * 100}%;width:${2 / tot * 100}%"></i>${R.bar ? `<span class="bb" style="left:${mw / tot * 100}%"></span>` : ''}</div></div>`;
  }).join('');
  $('rT').textContent = R.bar ? S_.barT[0] : bad ? S_.barT[1](bad) : S_.barT[2];
}
seg($('rM'), S_.barModes, 0, i => { R.bar = i; drawBar(); });
$('rR').textContent = S_.other;
$('rR').addEventListener('click', () => { newD(); drawBar(); });
safe(drawBar);

/* ---------- recorded: stride sweep ---------- */
const ST = rec('04-banks_banks', 'stride'), meta = recMeta('04-banks_banks');
let fit = null;
safe(() => {
  if (!ST) return;
  /* least squares: ms = a + b * passes */
  const xs = ST.map(r => gcd(r.stride, 32)), ys = ST.map(r => r.ms), n = xs.length;
  const mx = xs.reduce((a, b) => a + b) / n, my = ys.reduce((a, b) => a + b) / n;
  const b = xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / xs.reduce((s, x) => s + (x - mx) ** 2, 0);
  fit = {a: my - b * mx, b};
  const t = s => ST.find(r => r.stride === s).ms;
  $('aS').innerHTML = [[1, 0], [3, 1], [2, 2], [32, 3]].map(([s, k]) => `<div><b>${nf(t(s), 2)} ${S_.ms}</b>${S_.aS[k]}</div>`).join('');
  $('aT').textContent = S_.aT(nf(t(32) / t(1), 1));
  $('sL').innerHTML = `<span class="tag rec">${G.t('recorded')}</span> ${S_.sL} · ${esc(meta.device)}`;
  $('sT').textContent = S_.sT(nf(fit.a, 2), nf(fit.b, 3), nf(t(32), 2), nf(t(1), 2));
});
function drawStride() {
  const s = $('sG'), W = s.clientWidth, Hh = s.clientHeight; if (!W || !Hh || !ST) return;
  const ml = 44, mr = 8, mt = 10, mb = 34, pw = W - ml - mr, ph = Hh - mt - mb;
  const lo = Math.log2(Math.min(...ST.map(r => r.ms)) * .8), hi = Math.log2(Math.max(...ST.map(r => r.ms)) * 1.15);
  const Y = v => mt + ph - (Math.log2(v) - lo) / (hi - lo) * ph, cw = pw / ST.length, X = i => ml + i * cw;
  let g = '';
  for (let e = Math.ceil(lo); e <= hi; e++) { const v = 2 ** e; g += `<line x1="${ml}" x2="${W - mr}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--ln)"/><text class="ax" x="${ml - 6}" y="${Y(v) + 4}" text-anchor="end">${v < 1 ? nf(v, 1) : nf(v)}</text>`; }
  ST.forEach((r, i) => {
    const p = gcd(r.stride, 32), fill = p === 1 ? 'var(--te)' : `color-mix(in srgb,var(--cu) ${40 + Math.log2(p) * 12}%,var(--ink))`;
    g += `<rect x="${X(i) + cw * .12}" y="${Y(r.ms)}" width="${cw * .76}" height="${mt + ph - Y(r.ms)}" rx="1.5" fill="${fill}"><title>${S_.strideAx} ${r.stride}: ${nf(r.ms, 4)} ${S_.ms}, gcd = ${p}</title></rect>`;
    if (fit) { const m = fit.a + fit.b * p; if (m > 0) g += `<line x1="${X(i) + cw * .05}" x2="${X(i) + cw * .95}" y1="${Y(m)}" y2="${Y(m)}" stroke="var(--au)" stroke-width="2.5"/>`; }
    if (r.stride === 1 || r.stride % (W < 520 ? 8 : 4) === 0) g += `<text class="ax" x="${X(i) + cw / 2}" y="${Hh - mb + 16}" text-anchor="middle">${r.stride}</text>`;
  });
  g += `<text class="ax" x="${ml + pw / 2}" y="${Hh - 4}" text-anchor="middle">${S_.strideAx}</text><text class="ax" x="2" y="${mt + 2}" dominant-baseline="hanging">${S_.ms}</text>`;
  s.innerHTML = g;
}
const roS = new ResizeObserver(() => safe(drawStride)); roS.observe($('sF'));

/* ---------- recorded: transposes ---------- */
safe(() => {
  const tr = rec('04-banks_banks', 'transpose'), cp = rec('05-reduction_reduce', 'copy');
  if (!tr) return;
  const items = tr.map(r => ({label: S_.kn[r.kernel] || esc(r.kernel), value: r.gbps, cls: r.kernel === 'tile_padded' ? 'lo' : '', text: nf(r.gbps, 1)}));
  if (cp) items.push({label: S_.copyN, value: cp[0].gbps, cls: 'ceil', text: nf(cp[0].gbps, 1)});
  bars($('tB'), items);
  $('tL').innerHTML = `<span class="tag rec">${G.t('recorded')}</span> ${S_.tL}`;
  const k = n => tr.find(r => r.kernel === n).gbps;
  const pad = (k('tile_padded') / k('tile') - 1) * 100;
  $('tT').textContent = S_.tT(nf(k('tile') / k('naive'), 1), nf(pad), cp ? nf(k('tile_padded') / cp[0].gbps * 100) : '—');
  $('aP').textContent = S_.aP(nf(pad));
});
/* "When it does not pay": chapter 6's tiled kernels as a share of the FP32 peak (2n³ FLOP, n = 2048, about 13.4 TFLOP/s) */
safe(() => {
  const mm = rec('06-matmul_matmul', 'kernels') || [], f = n => { const r = mm.find(x => x.kernel === n); return r ? nf(2 * 2048 ** 3 / (r.ms / 1e3) / 13.4e12 * 100) + '%' : '—'; };
  $('nP1').textContent = f('smem_tiles'); $('nP2').textContent = f('register_tiles');
});

/* ---------- live bench: five transposes ---------- */
const N = 4096, NN = N * N, CHECK_ROWS = 64;
const KS = [0, 1, 2, 3, 4].map(i => $('k' + i).textContent);
const MODEL = [1, 2 / 9, 1, 1, 1];
const B = {g: null, res: store('shared.res'), busy: false};
seg($('bKs'), S_.verS, 2, i => document.querySelectorAll('#bench-sec [data-k]').forEach(d => { d.hidden = +d.dataset.k !== i; }));
function drawBench() {
  const mine = B.res && B.res.pts;
  if (mine) {
    const pts = B.res.pts, c = pts[0].gb || 1;
    bars($('bB'), pts.map((p, i) => ({label: esc(S_.ver[i]), value: p.gb || 0, cls: i === 0 ? 'ceil' : i >= 3 ? 'lo' : '', text: p.gb ? nf(p.gb, 0) + (p.ok === false ? ' ✗' : '') : '—'})));
    $('bL').innerHTML = `<span class="tag live">${G.t('live')}</span> ${S_.liveL(esc(B.res.name))}`;
    $('bT').textContent = pts.length === 5 && pts.every(p => p.gb) ? S_.liveT(nf(pts[1].gb / c * 100), nf(pts[2].gb / c * 100), nf(Math.max(pts[3].gb, pts[4].gb) / c * 100)) + (pts.some(p => p.ok === false) ? ' ✗ ' + S_.bad : '') : '';
  } else {
    bars($('bB'), MODEL.map((m, i) => ({label: esc(S_.ver[i]), value: m, cls: 'md', text: nf(m * 100) + '%'})));
    $('bL').innerHTML = `<span class="tag mod">${G.t('model')}</span> ${S_.modelL}`;
    $('bT').textContent = S_.modelT;
  }
}
async function initBench() {
  const g = await gpu($('bSt'));
  if (!g) return;
  B.g = {...g, short: g.info.description || g.info.vendor || g.name};
  $('bRun').disabled = false;
}
async function runBench() {
  if (!B.g || B.busy) return;
  B.busy = true; $('bRun').setAttribute('aria-disabled', 'true');
  const {dev} = B.g;
  const host = new Float32Array(NN);
  let s = 11; for (let i = 0; i < NN; i++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; host[i] = ((s >>> 0) % 2000) / 1000 - 1; }
  const src = dev.createBuffer({size: NN * 4, usage: GPUBufferUsage.STORAGE, mappedAtCreation: true});
  new Float32Array(src.getMappedRange()).set(host); src.unmap();
  const dst = dev.createBuffer({size: NN * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC});
  const ub = dev.createBuffer({size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST});
  const rb = dev.createBuffer({size: CHECK_ROWS * N * 4, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST});
  dev.queue.writeBuffer(ub, 0, new Uint32Array([N, 0, 0, 0]));
  const pts = [];
  try {
    for (let i = 0; i < KS.length; i++) {
      $('bSt').innerHTML = S_.measuring(esc(S_.ver[i]), i + 1, KS.length);
      dev.pushErrorScope('validation');
      const pipe = await dev.createComputePipelineAsync({layout: 'auto', compute: {module: dev.createShaderModule({code: KS[i]}), entryPoint: 'main'}});
      const bg = dev.createBindGroup({layout: pipe.getBindGroupLayout(0), entries: [src, dst, ub].map((b, k) => ({binding: k, resource: {buffer: b}}))});
      const err = await dev.popErrorScope(); if (err) throw new Error(err.message);
      const t = await timeIt(dev, enc => { const p = enc.beginComputePass(); p.setPipeline(pipe); p.setBindGroup(0, bg); p.dispatchWorkgroups(N / 32, N / 32); p.end(); });
      /* check the first rows of the output */
      const e = dev.createCommandEncoder(); e.copyBufferToBuffer(dst, 0, rb, 0, CHECK_ROWS * N * 4); dev.queue.submit([e.finish()]);
      await rb.mapAsync(GPUMapMode.READ);
      const out = new Float32Array(rb.getMappedRange());
      let ok = true;
      for (let y = 0; y < CHECK_ROWS && ok; y++) for (let x = 0; x < N; x += 7) { if (out[y * N + x] !== (i === 0 ? host[y * N + x] : host[x * N + y])) { ok = false; break; } }
      rb.unmap();
      pts.push({gb: 2 * NN * 4 / t / 1e9, ok});
      $('bPr').style.width = ((i + 1) / KS.length * 100) + '%';
      B.res = {pts: pts.slice(), name: B.g.short}; drawBench();
    }
    store('shared.res', B.res);
    $('bSt').innerHTML = S_.done(esc(B.g.short));
  } catch (e) { $('bSt').innerHTML = S_.broke + esc(e.message || e); }
  [src, dst, ub, rb].forEach(b => b.destroy()); B.busy = false; $('bRun').removeAttribute('aria-disabled'); $('bRun').disabled = !B.g;
}
$('bRun').textContent = S_.run;
$('bRun').addEventListener('click', runBench);
safe(drawBench);
initBench();
}
