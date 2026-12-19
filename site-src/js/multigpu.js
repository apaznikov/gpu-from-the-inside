/* Chapter 15, many GPUs: the PCIe tree at the top with the path of a transfer, the recorded copies and all-reduces
   (runs/2026-12-20), and the ring model with the vendor's NVLink figures. */
{
const {$, esc, nf, safe, seg, rec, lang} = G;
const RU = lang === 'ru';
const L = (en, ru) => RU ? ru : en;
const pl = (n, ...f) => G.pl(n, ...f);
const times = x => RU ? `в ${nf(x, 2)} раза` : `${nf(x, 2)} times`;
const modL = what => `<span class="tag mod">${esc(G.t('model'))}</span> ${what}`;
const recT = () => `<span class="tag rec">${esc(G.t('recorded'))}</span>`;
const GBs = L('GB/s', 'ГБ/с'), MS = L('ms', 'мс');
const size = b => b >= 1 << 30 ? nf(b / 2 ** 30) + ' ' + L('GiB', 'ГиБ') : b >= 1 << 20 ? nf(b / 2 ** 20) + ' ' + L('MiB', 'МиБ') : nf(b / 1024) + ' ' + L('KiB', 'КиБ');
/* vendor figure, Turing whitepaper: TU102 has two NVLink x8 links of up to 25 GB/s in each direction */
const NVLINK_GBS = 2 * 25;

/* ---------- the PCIe tree and the path of a transfer ---------- */
const ring = ids => ids.map((g, i) => [g, ids[(i + 1) % ids.length]]);
const SC = [
  {b: L('copy 0 → 1', 'копия 0 → 1'), f: [[0, 1]]},
  {b: L('copy 0 → 4', 'копия 0 → 4'), f: [[0, 4]]},
  {b: L('all-reduce 0, 1', 'all-reduce 0, 1'), f: ring([0, 1])},
  {b: L('all-reduce 0, 4', 'all-reduce 0, 4'), f: ring([0, 4])},
  {b: L('all-reduce 0–3', 'all-reduce 0–3'), f: ring([0, 1, 2, 3])},
  {b: L('all-reduce 0–7', 'all-reduce 0–7'), f: ring([0, 1, 2, 3, 4, 5, 6, 7])},
  {b: L('NVLink 0 ↔ 1, model', 'NVLink 0 ↔ 1, модель'), f: [[0, 1], [1, 0]], nv: true}];
let cur = 0;
function drawTree() {
  const s = $('tG'), W = Math.max(280, s.clientWidth || 600), narrow = W < 620, Hh = 280;
  const hx = W / 2, hy = 34, sw = [W * .27, W * .73], sy = 130, gy = 230, gw = Math.min(54, (W / 2 - 24) / 4 - 6);
  const gx = g => { const k = g % 4, side = g < 4 ? 0 : 1; return sw[side] + (k - 1.5) * (gw + (narrow ? 4 : 10)); };
  const used = new Set(), sc = SC[cur];
  sc.f.forEach(([a, b]) => {
    if (sc.nv) { used.add('nv'); return; }
    used.add('g' + a); used.add('g' + b); used.add('u' + (a < 4 ? 0 : 1)); used.add('u' + (b < 4 ? 0 : 1));
  });
  const ln = (x1, y1, x2, y2, on) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${on ? 'var(--cu)' : 'var(--ln)'}" stroke-width="${on ? 4 : 2}" stroke-linecap="round"/>`;
  let g = '';
  [0, 1].forEach(k => { g += ln(hx, hy + 22, sw[k], sy - 16, used.has('u' + k)); });
  for (let i = 0; i < 8; i++) g += ln(sw[i < 4 ? 0 : 1], sy + 16, gx(i), gy - 18, used.has('g' + i));
  if (sc.nv) g += `<path d="M ${gx(0)} ${gy + 18} Q ${(gx(0) + gx(1)) / 2} ${gy + 52} ${gx(1)} ${gy + 18}" fill="none" stroke="var(--te)" stroke-width="4" stroke-dasharray="7 5"/>`;
  g += `<rect x="${hx - 92}" y="${hy - 22}" width="184" height="44" rx="5" fill="${sc.nv ? 'var(--s1)' : 'color-mix(in srgb,var(--au) 22%,var(--s2))'}" stroke="var(--ln)"/><text x="${hx}" y="${hy + 5}" text-anchor="middle" style="font:600 13px 'IBM Plex Mono',monospace;fill:var(--ink)">${L('CPU · host memory', 'CPU · память хоста')}</text>`;
  [0, 1].forEach(k => { g += `<rect x="${sw[k] - 58}" y="${sy - 16}" width="116" height="32" rx="4" fill="var(--s1)" stroke="var(--ln)"/><text x="${sw[k]}" y="${sy + 5}" text-anchor="middle" style="font:13px 'IBM Plex Mono',monospace;fill:var(--ink)">${L('switch', 'коммутатор')} ${'AB'[k]}</text>`;
    g += `<text class="lb" x="${(hx + sw[k]) / 2 + (k ? 10 : -10)}" y="${(hy + sy) / 2 + 4}" text-anchor="${k ? 'start' : 'end'}" style="font:12px 'IBM Plex Mono',monospace;fill:var(--mut)">${narrow ? '' : L('uplink', 'восходящий канал') + ' '}${'AB'[k]}</text>`; });
  for (let i = 0; i < 8; i++) {
    const on = sc.f.some(([a, b]) => a === i || b === i);
    g += `<rect x="${gx(i) - gw / 2}" y="${gy - 18}" width="${gw}" height="36" rx="4" fill="${on ? 'var(--cu)' : 'var(--s2)'}" stroke="var(--ln)"/><text x="${gx(i)}" y="${gy + 5}" text-anchor="middle" style="font:600 13px 'IBM Plex Mono',monospace;fill:${on ? 'var(--on)' : 'var(--ink)'}">${narrow ? i : 'GPU ' + i}</text>`;
  }
  s.setAttribute('viewBox', `0 0 ${W} ${Hh}`); s.innerHTML = g;
  const path = (a, b) => `GPU ${a} → ${L('switch', 'коммутатор')} ${'AB'[a < 4 ? 0 : 1]} → ${L('uplink', 'восходящий канал')} ${'AB'[a < 4 ? 0 : 1]} → ${L('host memory', 'память хоста')} → ${L('uplink', 'восходящий канал')} ${'AB'[b < 4 ? 0 : 1]} → ${L('switch', 'коммутатор')} ${'AB'[b < 4 ? 0 : 1]} → GPU ${b}`;
  let c;
  if (sc.nv) c = modL(L('With an NVLink bridge between two cards, the data would go straight from one to the other and stay off PCIe. This host has no bridge; the path is the vendor\'s description, not a measurement.', 'С мостом NVLink между двумя картами данные шли бы прямо с одной на другую, минуя PCIe. На этом хосте моста нет; путь взят из описания производителя, это не замер.'));
  else if (sc.f.length === 1) c = L(`The copy goes ${path(...sc.f[0])}.`, `Копия идёт так: ${path(...sc.f[0])}.`);
  else c = L(`In the ring every GPU sends to the next one and receives from the one before, all at once. Each send goes up to host memory and down again, for example ${path(...sc.f[0])}.`, `В кольце каждая видеокарта отправляет данные следующей и получает от предыдущей, все одновременно. Каждая отправка поднимается в память хоста и опускается обратно, например ${path(...sc.f[0])}.`);
  $('tC').innerHTML = c;
}
safe(() => {
  seg($('tS'), SC.map(x => x.b), 0, i => { cur = i; safe(drawTree); G.say($('tC').innerText); });
  $('tK').innerHTML = `<span><i style="background:var(--cu)"></i>${L('links the transfer crosses', 'каналы, по которым идёт передача')}</span><span><i style="background:var(--te)"></i>${L('NVLink bridge (model)', 'мост NVLink (модель)')}</span>`;
  drawTree();
  new ResizeObserver(() => safe(drawTree)).observe($('tF'));
});

/* ---------- recorded: peer access and staged copies ---------- */
const P2P = rec('15-multigpu_p2p', 'peer_copy'), CAN = rec('15-multigpu_p2p', 'can_access_peer'), H2D = rec('15-multigpu_p2p', 'host_to_device');
const ST = rec('10-async_streams', 'copy');
const pairOf = r => `${r.src}→${r.dst}`;
safe(() => {
  if (!P2P || !CAN || !H2D) return;
  const yes = CAN.filter(r => r.can_access).length, on = P2P.filter(r => r.peer_access === 'on');
  $('pA').textContent = yes ? L(`1 for ${yes} of ${CAN.length} ordered pairs`, `1 для ${yes} из ${CAN.length} упорядоченных пар`) : L(`0 for all ${CAN.length} ordered pairs of the eight GPUs, and the copies with peer access switched on report ${on.every(r => r.check === 'not_supported') ? '"not supported"' : 'mixed results'}`, `0 для всех ${CAN.length} упорядоченных пар из восьми видеокарт, а копии с включённым доступом к памяти соседа сообщают ${on.every(r => r.check === 'not_supported') ? '«не поддерживается»' : 'разные результаты'}`);
  const off = P2P.filter(r => r.peer_access === 'off' && typeof r.bytes === 'number'), big = r => r.bytes >= 64 << 20;
  const pairs = [...new Set(off.map(pairOf))];
  const avg = (rows) => rows.reduce((a, r) => a + r.gbps, 0) / rows.length;
  const cls = k => off.filter(r => r.link === k && big(r));
  const h2d = avg(H2D);
  const pin = n => ST && ST.find(r => r.memory === 'pinned' && r.direction === n);
  const model = pin('h2d') && pin('d2h') ? 1 / (1 / pin('h2d').gbps + 1 / pin('d2h').gbps) : null;
  $('pB').innerHTML = recT() + ' ' + L(`From 64 MiB up the pairs under one switch copy at ${nf(avg(cls('PIX')), 2)} GB/s on average and the pairs across switches at ${nf(avg(cls('NODE')), 2)} GB/s, about half the ${nf(h2d, 2)} GB/s that one GPU gets from pinned host memory.`, `Начиная с 64 МиБ пары под одним коммутатором копируют в среднем со скоростью ${nf(avg(cls('PIX')), 2)} ГБ/с, а пары через два коммутатора — ${nf(avg(cls('NODE')), 2)} ГБ/с, около половины тех ${nf(h2d, 2)} ГБ/с, которые одна видеокарта получает из закреплённой памяти хоста.`)
    + (model ? ' ' + modL(L(`If the two halves of the copy run one after the other at chapter 10's pinned rates, the model gives ${nf(model, 2)} GB/s.`, `Если две половины копии идут одна за другой со скоростями закреплённой памяти из главы 10, модель даёт ${nf(model, 2)} ГБ/с.`)) : '');
  $('cL').innerHTML = G.recLabel('15-multigpu_p2p', L('cudaMemcpyPeerAsync without peer access, GB/s', 'cudaMemcpyPeerAsync без доступа к памяти соседа, ГБ/с'));
  const mx = Math.max(...off.map(r => r.gbps), h2d);
  const items = pairs.map(p => { const rows = off.filter(r => pairOf(r) === p); return [rows[0].link, p, rows.filter(r => r.bytes === Math.min(...rows.map(x => x.bytes)))[0], avg(rows.filter(big))]; });
  G.bars($('cB'), [...items.flatMap(([k, p, small, av]) => [
      {label: `${p} ${k}, ${size(small.bytes)}`, value: small.gbps, cls: 'md', text: nf(small.gbps, 2)},
      {label: `${p} ${k}, ${L('64 MiB–1 GiB', '64 МиБ – 1 ГиБ')}`, value: av, cls: k === 'PIX' ? '' : 'lo', text: nf(av, 2)}]),
    {label: L('host → GPU, pinned', 'хост → GPU, закреплённая'), value: h2d, cls: 'lo', text: nf(h2d, 2)}], mx);
  const slow = off.filter(r => r.gbps < .5 * avg(off));
  $('cT').innerHTML = L('Dashed: the smallest copy of each pair. The host-to-device bar is the mean over the GPUs the program measured.', 'Штрихом: самая маленькая копия каждой пары. Полоса «хост → GPU» — среднее по видеокартам, которые измерила программа.');
  $('cP').innerHTML = L(`Small copies were expected to be slower, since a copy has fixed costs, and ${slow.length === 1 ? 'three of the four pairs copy 1 MiB about as fast as 1 GiB' : 'most pairs copy small buffers about as fast as large ones'}. ${slow.length ? `The exception is ${slow.map(r => `${pairOf(r)} at ${size(r.bytes)}, ${nf(r.gbps, 2)} GB/s`).join(', ')}, the first copy across switches in the run. The record does not show why, and one value is not enough to tell a cost of that pair from a hiccup.` : ''}`,
    `Ожидалось, что маленькие копии будут медленнее, ведь у копии есть постоянные затраты, а ${slow.length === 1 ? 'три пары из четырёх копируют 1 МиБ почти так же быстро, как 1 ГиБ' : 'большинство пар копируют маленькие буферы почти так же быстро, как большие'}. ${slow.length ? `Исключение — ${slow.map(r => `${pairOf(r)} при ${size(r.bytes)}, ${nf(r.gbps, 2)} ГБ/с`).join(', ')}, первая копия через два коммутатора в прогоне. Почему, запись не показывает, а по одному значению не отличить свойство этой пары от случайной задержки.` : ''}`);
});

/* ---------- recorded: all-reduce ---------- */
const AR = {'2pix': rec('15-multigpu_allreduce_2pix', 'allreduce'), '2node': rec('15-multigpu_allreduce_2node', 'allreduce'), '4': rec('15-multigpu_allreduce_4', 'allreduce'), '8': rec('15-multigpu_allreduce_8', 'allreduce')};
const AN = {'2pix': L('GPUs 0, 1 (one switch)', 'GPU 0, 1 (один коммутатор)'), '2node': L('GPUs 0, 4 (two switches)', 'GPU 0, 4 (два коммутатора)'), '4': L('GPUs 0–3 (one switch)', 'GPU 0–3 (один коммутатор)'), '8': L('GPUs 0–7 (two switches)', 'GPU 0–7 (два коммутатора)')};
/* transfers that share one uplink in one direction, in the ring through host memory: 0,1 send both up switch A; 0,4
   one each; 0–3 four up switch A; the ring 0..7 sends four up each switch */
const KEYS = ['2pix', '2node', '4', '8'];  /* the order of the panels (Object.keys would put '4' and '8' first) */
const SHARE = {'2pix': 2, '2node': 1, '4': 4, '8': 4};
const COL = {'2pix': 'var(--cu)', '2node': 'var(--te)', '4': 'var(--au)', '8': 'var(--vi)'};
const top = (rows, m) => rows.filter(r => r.method === m).sort((a, b) => b.bytes - a.bytes)[0];
const at = (rows, m, b) => rows.find(r => r.method === m && r.bytes === b);
let arK = 1;
function lines(svgId, series, opt) {
  const s = $(svgId), W = Math.max(260, s.clientWidth || 600), Hh = s.parentElement.clientHeight || 300;
  const pl_ = 40, pr = 10, pt = 12, pb = 40;
  const xs = series.flatMap(q => q.pts.map(p => p.x)), ys = series.flatMap(q => q.pts.map(p => p.y));
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y1 = Math.max(...ys) * 1.08;
  const X = x => pl_ + (x - x0) / (x1 - x0) * (W - pl_ - pr), Y = y => pt + (1 - y / y1) * (Hh - pt - pb);
  let g = '';
  for (let v = 0; v <= y1; v += y1 > 6 ? 2 : 1) g += `<line x1="${pl_}" y1="${Y(v)}" x2="${W - pr}" y2="${Y(v)}" stroke="var(--ln)" stroke-width=".6"/><text x="${pl_ - 6}" y="${Y(v) + 4}" text-anchor="end" style="font:12px 'IBM Plex Mono',monospace;fill:var(--mut)">${nf(v)}</text>`;
  (W < 520 ? [13, 20, 30] : [13, 16, 20, 24, 27, 30]).forEach(x => { if (x >= x0 && x <= x1) g += `<text x="${X(x)}" y="${Hh - 20}" text-anchor="${x === x1 ? 'end' : x === x0 ? 'start' : 'middle'}" style="font:12px 'IBM Plex Mono',monospace;fill:var(--mut)">${size(2 ** x)}</text>`; });
  g += `<text x="${pl_}" y="${Hh - 2}" style="font:12px 'IBM Plex Mono',monospace;fill:var(--mut)">${opt.xlab}</text>`;
  series.forEach(q => {
    g += `<polyline fill="none" stroke="${q.col}" stroke-width="2.2" ${q.dash ? 'stroke-dasharray="6 4"' : ''} points="${q.pts.map(p => X(p.x) + ',' + Y(p.y)).join(' ')}"/>`;
    q.pts.forEach(p => { g += `<circle cx="${X(p.x)}" cy="${Y(p.y)}" r="2.8" fill="${q.col}"><title>${esc(q.name)}, ${size(2 ** p.x)}: ${nf(p.y, 2)} ${GBs}</title></circle>`; });
  });
  s.setAttribute('viewBox', `0 0 ${W} ${Hh}`); s.innerHTML = g;
}
function drawAR() {
  if (!AR['8']) return;
  const key = arK ? 'busbw_gbps' : 'algbw_gbps', ser = [];
  KEYS.forEach(k => { if (AR[k]) ser.push({name: 'NCCL, ' + AN[k], col: COL[k], pts: AR[k].filter(r => r.method === 'nccl').map(r => ({x: Math.log2(r.bytes), y: r[key]}))}); });
  ['2pix', '2node'].forEach(k => { if (AR[k]) ser.push({name: L('host-staged, ', 'через хост, ') + AN[k], col: COL[k], dash: true, pts: AR[k].filter(r => r.method === 'host_staged').map(r => ({x: Math.log2(r.bytes), y: r[key]}))}); });
  lines('aG', ser, {xlab: L('buffer per GPU', 'буфер на видеокарту')});
}
safe(() => {
  if (!AR['8'] || !H2D) return;
  const h2d = H2D.reduce((a, r) => a + r.gbps, 0) / H2D.length;
  const big = Object.fromEntries(KEYS.map(k => [k, top(AR[k], 'nccl')]));
  const p = big['2pix'], n = big['2node'], hp = top(AR['2pix'], 'host_staged'), hn = top(AR['2node'], 'host_staged');
  $('pC').innerHTML = L(`At ${size(p.bytes)} the pair under one switch reaches a bus bandwidth of ${nf(p.busbw_gbps, 2)} GB/s and the pair across switches ${nf(n.busbw_gbps, 2)} GB/s, ${times(n.busbw_gbps / p.busbw_gbps)} as much. The host-staged all-reduce, which has both GPUs copy at the same time, shows nearly the same ratio, ${nf(hn.busbw_gbps / hp.busbw_gbps, 2)}. That fits a shared uplink. The host-staged control ran on the same two pairs, though, and each class was measured on one pair only, so the record cannot separate the topology from these particular cards.`,
    `При ${size(p.bytes)} пара под одним коммутатором достигает шинной пропускной способности ${nf(p.busbw_gbps, 2)} ГБ/с, а пара через два коммутатора — ${nf(n.busbw_gbps, 2)} ГБ/с, ${times(n.busbw_gbps / p.busbw_gbps)} больше. All-reduce через хост, в котором обе видеокарты копируют одновременно, даёт почти то же отношение, ${nf(hn.busbw_gbps / hp.busbw_gbps, 2)}. Это согласуется с общим восходящим каналом. Но контрольный вариант через хост шёл на тех же двух парах, а каждый класс измерен лишь на одной паре, поэтому отделить топологию от особенностей этих карт запись не позволяет.`) + ' ' + recT();
  $('aL').innerHTML = G.recLabel('15-multigpu_allreduce_8', L('all-reduce of float buffers, NCCL ', 'all-reduce буферов float, NCCL ') + esc(String((G.recMeta('15-multigpu_allreduce_8') || {}).nccl || '')).replace(/^(\d)(\d\d)(\d\d)$/, (m, a, b, c) => `${a}.${+b}.${+c}`));
  seg($('aM'), ['algbw', 'busbw'], 1, i => { arK = i; safe(drawAR); });
  $('aK').innerHTML = KEYS.map(k => `<span><i style="background:${COL[k]}"></i>${AN[k]}</span>`).join('') + `<span><i style="background:repeating-linear-gradient(90deg,var(--mut) 0 6px,transparent 6px 10px)"></i>${L('host-staged, two GPUs', 'через хост, две видеокарты')}</span>`;
  $('aTab').innerHTML = KEYS.map(k => `<tr><td data-l="${L('GPUs', 'GPU')}">${AN[k]}</td><td class="n" data-l="algbw">${nf(big[k].algbw_gbps, 2)}</td><td class="n" data-l="busbw">${nf(big[k].busbw_gbps, 2)}</td><td class="n" data-l="${L('sharing', 'делят канал')}">${SHARE[k]}</td><td class="n" data-l="${L('bound', 'предел')}">${nf(h2d / SHARE[k], 2)}</td></tr>`).join('');
  $('aU').innerHTML = L(`${GBs} at ${size(p.bytes)}. The model divides the host-to-device rate the program measured, ${nf(h2d, 2)} GB/s, by the sharing, the number of the ring's transfers that go through one uplink in one direction. Every recorded bus bandwidth stays below its bound, and the order of the bounds is the order of the records. The record does not measure the uplinks, so this is a model that fits the record, not a reading of it.`,
    `${GBs} при ${size(p.bytes)}. Модель делит скорость хост → устройство, которую измерила программа, ${nf(h2d, 2)} ГБ/с, на число передач кольца, которые делят один восходящий канал в одном направлении (столбец «делят канал»). Все записанные шинные пропускные способности ниже своих пределов, и порядок пределов совпадает с порядком записей. Запись не измеряет каналы коммутаторов, так что это модель, согласная с записью, а не её показание.`);
  const s2 = Math.min(...AR['2pix'].map(r => r.bytes)), smallN = k => at(AR[k], 'nccl', s2), smallH = k => at(AR[k], 'host_staged', s2);
  const over1 = k => AR[k].filter(r => r.method === 'nccl' && r.algbw_gbps > 1 && r.bytes <= 64 << 10).map(r => r.bytes);
  $('aP').innerHTML = L(`Large buffers settle at a bus bandwidth well below one PCIe link: ${KEYS.map(k => `${nf(big[k].busbw_gbps, 2)} GB/s for ${AN[k]}`).join(', ')}. NCCL beats the host-staged version at ${size(p.bytes)}, by ${nf(hp.ms / p.ms, 2)} times on GPUs 0 and 1 and ${nf(hn.ms / n.ms, 2)} on GPUs 0 and 4. The host-staged version finishes both copies up to the host before it starts either copy down (lines 129 to 138 of <code>allreduce.cu</code>), while NCCL's ring keeps both directions busy. At ${size(s2)} the order turns: the host-staged version takes ${nf(smallH('2pix').ms * 1000, 0)} µs against NCCL's ${nf(smallN('2pix').ms * 1000, 0)} µs on GPUs 0 and 1. Small buffers were expected to stay under 1 GB/s of algorithm bandwidth; with two GPUs NCCL passed it from ${size(Math.min(...over1('2pix'), ...over1('2node')))} on.`,
    `Большие буферы выходят на шинную пропускную способность намного ниже одного канала PCIe: ${KEYS.map(k => `${nf(big[k].busbw_gbps, 2)} ГБ/с у ${AN[k]}`).join(', ')}. NCCL обгоняет вариант через хост при ${size(p.bytes)}: в ${nf(hp.ms / p.ms, 2)} раза на GPU 0 и 1 и в ${nf(hn.ms / n.ms, 2)} раза на GPU 0 и 4. Вариант через хост заканчивает обе копии вверх, к хосту, прежде чем начать копии вниз (строки 129–138 файла <code>allreduce.cu</code>), а кольцо NCCL занимает оба направления сразу. При ${size(s2)} порядок меняется: вариант через хост занимает ${nf(smallH('2pix').ms * 1000, 0)} мкс против ${nf(smallN('2pix').ms * 1000, 0)} мкс у NCCL на GPU 0 и 1. От маленьких буферов ждали алгоритмической пропускной способности ниже 1 ГБ/с; на двух видеокартах NCCL превысил её начиная с ${size(Math.min(...over1('2pix'), ...over1('2node')))}.`);
  $('aT').innerHTML = L('Solid: NCCL; dashed: the host-staged all-reduce of the same pair. The listing is the 8-GPU record.', 'Сплошные: NCCL; штриховые: all-reduce через хост на той же паре. Листинг — запись для восьми видеокарт.');
  drawAR();
  new ResizeObserver(() => safe(drawAR)).observe($('aF'));
  document.addEventListener('predicted', () => safe(drawAR));
});

/* ---------- model: the ring with an NVLink bridge ---------- */
function drawNV() {
  const r2 = AR['2node'], r1 = AR['2pix']; if (!r2 || !H2D) return;
  const e = +$('nS').value, S = 2 ** e, h2d = H2D.reduce((a, r) => a + r.gbps, 0) / H2D.length;
  $('nSv').textContent = size(S);
  const t = B => S / (B * 1e6);  /* n = 2: 2(n - 1) / n = 1 */
  const shown = G.answered('p-pair'), T = ms => ms < 0.1 ? nf(ms * 1000, ms < 0.001 ? 2 : 1) + ' ' + L('µs', 'мкс') : nf(ms, ms < 1 ? 3 : 1) + ' ' + MS;
  const a = at(r2, 'nccl', S), b = at(r1, 'nccl', S);
  const items = [
    shown && a && {label: `${recT()} ${AN['2node']}`, value: a.ms, cls: '', text: T(a.ms)},
    shown && b && {label: `${recT()} ${AN['2pix']}`, value: b.ms, cls: '', text: T(b.ms)},
    {label: `${modL('')}${L('PCIe at the host-to-device rate', 'PCIe со скоростью хост → устройство')}`, value: t(h2d), cls: 'md', text: T(t(h2d))},
    {label: `${modL('')}${L('NVLink bridge, 50 GB/s each way', 'мост NVLink, 50 ГБ/с в каждую сторону')}`, value: t(NVLINK_GBS), cls: 'lo', text: T(t(NVLINK_GBS))}].filter(Boolean);
  G.bars($('nB'), items);
  $('nT').innerHTML = !shown ? L('The recorded rows appear once the question on the all-reduce pair above is answered.', 'Записанные строки появятся после ответа на вопрос о паре в all-reduce выше.') : a ? L(`At ${size(S)} the GPU 0, 4 pair takes ${nf(a.ms / t(NVLINK_GBS), 1)} times as long as the NVLink model, and the GPU 0, 1 pair ${nf(b.ms / t(NVLINK_GBS), 1)} times. For small buffers the model is too simple, since it leaves out the fixed cost of every step, which the record shows dominating below about a hundred kilobytes.`,
    `При ${size(S)} пара GPU 0, 4 тратит в ${nf(a.ms / t(NVLINK_GBS), 1)} раза больше времени, чем модель с NVLink, а пара GPU 0, 1 — в ${nf(b.ms / t(NVLINK_GBS), 1)} раза. Для маленьких буферов модель слишком проста: в ней нет постоянной стоимости каждого шага, которая, судя по записи, преобладает ниже примерно сотни килобайт.`) : '';
}
safe(() => {
  if (!AR['2node']) return;
  $('nL').innerHTML = `${modL(L('ring all-reduce on two GPUs, time per all-reduce', 'кольцевой all-reduce на двух видеокартах, время одного all-reduce'))} · ${recT()} ${L('for comparison', 'для сравнения')}`;
  $('nS').addEventListener('input', () => safe(drawNV));
  drawNV();
  /* the recorded rates of the all-reduce pairs answer p-pair: the section's note and the NVLink panel's recorded rows follow it */
  const pairNote = () => { if ($('aW')) $('aW').hidden = G.answered('p-pair'); };
  pairNote();
  document.addEventListener('predicted', e => { if (e.detail === 'p-pair') { pairNote(); safe(drawNV); } });
  const P = 100e6, bytes = 4 * P, a8 = top(AR['8'], 'nccl'), a2 = top(AR['2node'], 'nccl');
  $('kQ').innerHTML = L('Data-parallel training all-reduces the gradients after every step. A model has 100 million FP32 parameters. How long does the all-reduce of its gradients take on all eight GPUs of this host, from the record, and how long on two GPUs joined by an NVLink bridge, from the model?',
    'Обучение с параллелизмом по данным после каждого шага выполняет all-reduce градиентов. У модели 100 миллионов параметров FP32. Сколько займёт all-reduce её градиентов на всех восьми видеокартах этого хоста по записи и на двух видеокартах с мостом NVLink по модели?');
  $('kA').innerHTML = L(`The gradients are 4 × 10<sup>8</sup> bytes = 400 MB per GPU. On eight GPUs the record's algorithm bandwidth for large buffers is ${nf(a8.algbw_gbps, 2)} GB/s, so about ${nf(bytes / (a8.algbw_gbps * 1e6), 0)} ms per step ${recT()}. On the pair across switches, ${nf(a2.algbw_gbps, 2)} GB/s gives about ${nf(bytes / (a2.algbw_gbps * 1e6), 0)} ms. With an NVLink bridge, busbw = 50 GB/s and n = 2 give 400 MB ÷ 50 GB/s = ${nf(bytes / (NVLINK_GBS * 1e6), 0)} ms ${modL('').trim()}. If one step of compute takes less than a few hundred milliseconds, this host spends more time adding gradients than computing them, and practitioners overlap the all-reduce with the backward pass or compress the gradients for that reason.`,
    `Градиенты занимают 4 × 10<sup>8</sup> байт = 400 МБ на видеокарту. На восьми видеокартах алгоритмическая пропускная способность для больших буферов по записи ${nf(a8.algbw_gbps, 2)} ГБ/с, то есть около ${nf(bytes / (a8.algbw_gbps * 1e6), 0)} мс на шаг ${recT()}. На паре через два коммутатора ${nf(a2.algbw_gbps, 2)} ГБ/с дают около ${nf(bytes / (a2.algbw_gbps * 1e6), 0)} мс. С мостом NVLink busbw = 50 ГБ/с и n = 2 дают 400 МБ ÷ 50 ГБ/с = ${nf(bytes / (NVLINK_GBS * 1e6), 0)} мс ${modL('').trim()}. Если шаг вычислений короче нескольких сотен миллисекунд, этот хост тратит на сложение градиентов больше времени, чем на их вычисление; поэтому all-reduce на практике совмещают с обратным проходом или сжимают градиенты.`);
});
}
