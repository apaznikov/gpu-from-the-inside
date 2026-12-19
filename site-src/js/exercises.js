/* Exercises page: one auto-graded exercise per chapter (numbered as the chapters), the predictions scoreboard.
   An item counts as solved only when it is answered right before its answer has been shown. A wrong try
   gets a hint (which field, which direction), never the value; "Show the answer" reveals the worked answer
   and marks the item shown, and "Another one" starts a new variant that can still be solved.
   The instructors page loads this file too: the answer key reads the right options from the exercises page
   and the values from the recorded runs when it loads. Every widget checks that its elements exist. */
{
const {$, esc, nf, safe, rec, store, lang} = G;
const RU = lang === 'ru';
const pl = (n, ...f) => G.pl(n, ...f);
/* a power of two written out in full, with the page's decimal mark (0.03125, 2) */
const ex2 = v => RU ? String(v).replace('.', ',') : String(v);
const S = RU ? {
  check: 'Проверить', next: 'Другое задание', newVar: 'Новый вариант:', yours: (v, ok, r) => ok ? `ваш ответ ${v}, верно` : `ваш ответ ${v}, неверно (${r})`, reset: 'Сначала', solved: 'решено', of: 'из',
  exSolved: 'решено заданий', firstTry: 'верно с первой попытки', shownN: n => pl(n, 'ответ показан', 'ответа показано', 'ответов показано'), preds: n => pl(n, 'прогноз в главах', 'прогноза в главах', 'прогнозов в главах'),
  forget: 'Забыть мои ответы', forgetQ: 'Удалить из этого браузера ответы на упражнения, ответы на вопросы главной страницы, прогнозы в главах, результат теста главы 9 и замер softmax главы 8?',
  forgetYes: 'Удалить', forgetNo: 'Оставить', forgot: 'Ответы удалены.',
  show: 'Показать ответ', shownH: 'Ответ.', late: 'Но ответ на этот вариант уже был показан, поэтому он не засчитан. «Другое задание» даст новый вариант.',
  lateMC: 'Но ответ уже был показан, поэтому задание не засчитано.',
  tryShow: 'Попробуйте ещё раз или нажмите «Показать ответ».', tryMC: 'Выберите другой вариант или нажмите «Показать ответ».',
  low: 'меньше верного', high: 'больше верного', wrongPick: 'не та', fieldOk: 'верно',
  before: 'Это задание уже решено в этом браузере. «Другое задание» даст новый вариант.', beforeMC: 'Решено ранее в этом браузере.',
  num: 'Введите число.', both: 'Ответьте на все вопросы.', all: 'Выберите ответ в каждой строке.',
  keyOff: '(страницу упражнений не удалось прочитать)', keyMiss: '(на странице упражнений нет этого вопроса)',
  /* 1 */
  g1q: (n, b) => `Ядро saxpy обрабатывает n = ${nf(n)} ${pl(n, 'элемент', 'элемента', 'элементов')}, по одному на поток, блоками по ${b} ${pl(b, 'потоку', 'потока', 'потоков')}: <code>saxpy&lt;&lt;&lt;blocks, ${b}&gt;&gt;&gt;(n, a, x, y)</code>.`,
  g1h: ['Блоков', 'Лишних потоков', 'Волн'],
  g1ok: (n, b, bl, idle, k, wave, w, last) => `Блоков ⌈${nf(n)} / ${b}⌉ = ${nf(bl)}. В них ${nf(bl * b)} ${pl(bl * b, 'поток', 'потока', 'потоков')}, из них ${nf(idle)} за концом массива, и ${pl(idle, 'его', 'их', 'их')} выключает <code>if (i &lt; n)</code>. SM вмещает min(16, 1024 / ${b}) = ${k} ${pl(k, 'блок', 'блока', 'блоков')}, волна — 68 × ${k} = ${nf(wave)} ${pl(wave, 'блок', 'блока', 'блоков')}, поэтому ${pl(w, 'нужна', 'нужны', 'нужно')} ${nf(w)} ${pl(w, 'волна', 'волны', 'волн')}` + (w > 1 && last ? `. В последней ${nf(last)} ${pl(last, 'блок', 'блока', 'блоков')}.` : '.'),
  /* 2 */
  e1q: c => `Блок из 128 потоков (4 варпа) выполняет <code>if (${esc(c)}) { 10 инструкций } else { 10 инструкций }</code>.`,
  e1h: ['Расходящихся варпов', 'Инструкций'],
  warp: 'варп', div: 'расходится', uni: 'не расходится',
  e1ok: (d, n) => `Расходящихся варпов: ${d} из 4. Каждый расходящийся варп выполняет обе ветки, поэтому инструкций 4 × 10 + ${d} × 10 = ${n}. Ниже маска каждого варпа: медь — then, бирюза — else.`,
  /* 3 */
  e2q: (t, e) => `Указатель <code>${t}* p</code> выровнен на 256 байт, <code>i</code> — номер дорожки в варпе (0…31). Каждый поток читает <code>${esc(e)}</code>.`,
  e2h: ['Секторов'],
  e2fb: (s, u, m) => `Секторов: ${s}. Варп передаёт ${m} ${pl(m, 'байт', 'байта', 'байт')}, из которых нужны ${u} (${nf(u / m * 100)}%).`,
  e2rec: (s, g, g1) => `В главе 3 копия с шагом ${s} записана со скоростью ${g} ГБ/с против ${g1} ГБ/с с шагом 1.`,
  e2off: (o, g, g1) => `Смещение на ${o} ${pl(o, 'элемент', 'элемента', 'элементов')} в записанном прогоне даёт ${g} ГБ/с против ${g1} ГБ/с без смещения. Лишний сектор на варп почти ничего не стоит.`,
  e2al: (o, g, g1) => `Смещение на ${o} ${pl(o, 'элемент', 'элемента', 'элементов')} оставляет варп на границах секторов, и в записанном прогоне ${g} ГБ/с против ${g1} ГБ/с без смещения.`,
  /* 4 */
  e3qa: (w, r, c) => `<code>__shared__ float t[32][${w}];</code> В каком банке лежит <code>t[${r}][${c}]</code>?`,
  e3qb: a => `Слово по байтовому смещению <code>${a}</code> в разделяемой памяти. В каком оно банке?`,
  e3qc: (d, e) => `${d} Каждая дорожка <code>lane</code> (0…31) читает <code>${esc(e)}</code>. Какова степень конфликта (сколько проходов нужно банкам)?`,
  e3ha: ['Банк'], e3hb: ['Степень'],
  e3fa: (i, b) => `Индекс слова ${i}, банк = ${i} mod 32 = ${b}.`,
  e3fb: d => (d === 1 ? 'Степень 1, потому что ни у одного банка не просят двух разных слов (одинаковое слово раздаётся всем сразу, это не конфликт).' : `Степень ${d}, потому что в самом нагруженном банке ${d} ${pl(d, 'разное слово', 'разных слова', 'разных слов')} (одинаковое слово раздаётся всем сразу, это не конфликт).`) + ' Ниже показано число разных слов в каждом банке.',
  e3rec: (s, x) => `Записано в главе 4: при шаге ${s} время составляет ${x} от времени при шаге 1.`,
  afterPred: ch => `Запись появится после блока «Предскажите» главы ${ch}.`, showRec: 'Показать запись',
  /* order */
  ordHint: 'Нажимайте на ядра по порядку, от самого быстрого к самому медленному.', ordPick: 'Ваш порядок', ordCheck: 'Проверить порядок',
  ordOk: 'Порядок совпадает с записанным (времена, различающиеся меньше чем на 3%, считаются равными).',
  ordNo: k => `Совпало позиций: ${k} из 4.`, ordShown: 'Записанный порядок, от самого быстрого:',
  ms: 'мс', model: 'модель', rec: 'записано',
  /* 6 */
  t6q: (n, T) => `C = A·B для матриц n × n из <code>float</code>, n = ${nf(n)}, ядром с тайлами в разделяемой памяти из главы 6, тайлы T × T, T = ${T}.`,
  t6h: ['Загрузок на FMA', 'Трафик DRAM'],
  t6ok: (T, x, gb, ms) => `Блок загружает тайл A и тайл B размером T × T на каждом шаге по k, и каждое число используется T раз, поэтому вместо 2 загрузок на FMA получается 2 / T = 2 / ${T} = ${x}. Каждое число A и B читается n / T раз: 2 · n² · (n / T) · 4 байта = ${gb} ГБ. При 616 ГБ/с это не меньше ${ms} мс.`,
  t6rec: (ms, b) => `В главе 6 ядро с тайлами 32 × 32 при n = 2048 заняло ${ms} мс, а один его трафик DRAM без кэшей при 616 ГБ/с занял бы ${b} мс.`,
  /* 7 */
  /* 8 */
  c8q: ops => `Цепочка поэлементных операций над векторами <code>float</code>, по ядру на операцию:<br>${ops}`,
  c8h: ['Байт по отдельности', 'Байт слитно'],
  c8ok: (u, f, parts, rd) => `По отдельности каждое ядро читает свои входы и пишет результат: ${parts} = ${u} ${pl(u, 'байт', 'байта', 'байт')} на элемент. Слитно память трогают только входные массивы (${rd}) и результат: ${f} ${pl(f, 'байт', 'байта', 'байт')}. На крыше памяти слитая цепочка быстрее в ${nf(u / f, 2)} раза.`,
  c8rec: (u, f) => `Программа главы 8 для записанной цепочки <code>y = gelu(x * w + b)</code> считает ${u} и ${f} ${pl(+String(f).replace(/\D/g, ''), 'байт', 'байта', 'байт')} на элемент.`,
  /* 9 */
  e6k: 'Ядро', e6F: 'операций с плавающей точкой', e6B: 'байт (минимум, по коду)', e6t: 'время',
  e6h: ['Интенсивность', 'Крыша'],
  e6a: 'Арифметическая интенсивность, ФЛОП на байт', e6b: 'Какая крыша над этой точкой?', mem: 'память', cmp: 'вычисления',
  e6fb: (i, g, roof, pct, mb) => `Интенсивность ${i} ФЛОП на байт. Ядро достигает ${g} ГФЛОП/с, крыша при этой интенсивности — ${roof} ГФЛОП/с (${pct}%). Над точкой — крыша ${mb ? 'пропускной способности памяти' : 'вычислений'}.`,
  e6q: (i, mb) => `Интенсивность ${i} ФЛОП на байт. Над точкой — крыша ${mb ? 'пропускной способности памяти' : 'вычислений'}. Доля крыши появится после ответа в задании главы 9.`,
  e6naive: pct => ` Но до неё ядру далеко (${pct}%). Оно в основном ждёт, потому что передаёт гораздо больше минимума байтов: каждый элемент читается много раз.`,
  axI: 'ФЛОП на байт', axP: 'ГФЛОП/с', roofL: 'крыша (паспорт, около)',
  /* 10 */
  e7q: (c, h, k, d) => `${c} ${pl(c, 'часть', 'части', 'частей')}, у каждой копирование на GPU ${h} мс, ядро ${k} мс, копирование обратно ${d} мс. Копирование туда, ядро и копирование обратно идут на трёх разных движках.`,
  e7h: ['В одном потоке команд', 'Конвейер'],
  e7fb: (s, p) => `Последовательно: ${s} мс. Конвейер: первая часть проходит все три стадии, а дальше каждую следующую задерживает самая длинная стадия, и всего выходит ${p} мс.`,
  e7rec: (a, b, x) => `Записано в главе 10: один поток команд — ${a} мс, четыре потока команд — ${b} мс, в ${x} раза быстрее.`,
  rows: ['туда', 'ядро', 'обратно'],
  /* 11 */
  e8q: s => `Оценки одной строки, по одной за раз: <code>${s}</code>. Онлайн-softmax хранит текущий максимум m и сумму l = Σ exp(xⱼ − m).`,
  e8h: ['l'],
  e8fb: 'При росте максимума старая сумма умножается на exp(m − m′). Шаги:',
  /* 12 */
  e9h: k => `Совпало ${k} из 6.`,
  e9gate: 'Здесь виден ответ на <a href="backend.html#p-exit">вопрос «Предскажите» главы 12</a>, поэтому сначала ответьте на него.', e9open: 'Показать всё равно',
  e9fb: 'PTX: строчные мнемоники с суффиксами типов и виртуальные регистры %r, %f, %p. SASS: прописные мнемоники, физические регистры R0…R254 и RZ, и константный банк c[0x0][…].',
  /* 14 */
  sbq: (k, t, b) => `Префиксная сумма n = 2<sup>${k}</sup> элементов типа <code>${t}</code> (${b} ${pl(b, 'байт', 'байта', 'байт')} на элемент) алгоритмом Hillis–Steele: каждый шаг — запуск ядра, который читает весь массив и пишет весь массив.`,
  sbh: ['Запусков', 'МБ'],
  sbok: (k, n, b, mb, one) => `Шагов log₂ n = ${k}, по одному запуску на шаг. Каждый проход читает и пишет n × ${b} байт: ${k} × 2 × ${nf(n)} × ${b} = ${mb} МБ (1 МБ = 10<sup>6</sup> байт). Однопроходное сканирование вроде CUB перемещает ${one} МБ, в ${k} ${pl(k, 'раз', 'раза', 'раз')} меньше.`,
  sbrec: (k, g, gp, c) => `В записи главы 14 при n = 2<sup>${k}</sup> Hillis–Steele даёт ${g} ГБ/с в пересчёте на один проход, то есть ${gp} ГБ/с на все ${k} ${pl(k, 'проход', 'прохода', 'проходов')}, а CUB — ${c} ГБ/с.`,
  svq: ls => `Тридцать две строки разреженной матрицы имеют такую длину (ненулевых элементов): <code>${ls}</code>. В скалярном ядре SpMV они достаются одному варпу, по строке на дорожку. В векторном каждая строка достаётся своему варпу, и его дорожки берут каждый 32-й элемент.`,
  svh: ['Итераций варпа, скалярное', 'Итераций варпов, векторное'],
  svok: (mx, sum, pc, vec) => `Скалярное: варп крутит цикл, пока не закончится самая длинная строка, ${mx} ${pl(mx, 'итерация', 'итерации', 'итераций')}. Из ${nf(32 * mx)} мест дорожек полезны ${nf(sum)} (${pc}%). Векторное: строка длины l занимает ⌈l / 32⌉ итераций своего варпа, в сумме ${nf(vec)}. Счёт учитывает только выдачу инструкций; доступы к памяти у двух ядер тоже разные (глава 3).`,
  svrec: (s, v) => `В записи главы 14 на степенной матрице скалярное ядро заняло ${s} мс, векторное — ${v} мс.`,
  stq: (N, t, p, f) => `Один проход ${p}-точечного трафарета по сетке ${nf(N)} × ${nf(N)} элементов <code>${t}</code>: ${f} ${pl(f, 'операция', 'операции', 'операций')} с плавающей точкой на точку. Каждое значение читается из DRAM один раз и пишется один раз.`,
  sth: ['ФЛОП на байт', 'мс'],
  stok: (f, b, I, c, ms) => `Байтов на точку 2 × ${b} = ${2 * b}, интенсивность ${f} ÷ ${2 * b} = ${I} ФЛОП на байт, намного левее точки излома. Время задаёт память: 2 × ${b} байт × N² ÷ ${c} ГБ/с = ${ms} мс при скорости копирования из записи главы 14.`,
  strec: (ms, m) => `В записи главы 14 пятиточечный проход по сетке 4096 × 4096 float занял ${ms} мс, а та же формула даёт ${m} мс.`,
  stnone: 'Скорость копирования берётся из записи главы 14, а она не загрузилась.',
  stcp: c => `Программа главы 14 измерила копирование внутри устройства со скоростью ${c} ГБ/с.`,
  /* 15 */
  bbq: (n, S, t) => `All-reduce буфера по ${nf(S)} МиБ на каждой из ${n} видеокарт занял ${t} мс.`,
  bbh: ['algbw, ГБ/с', 'busbw, ГБ/с'],
  bbok: (S, t, a, n, b) => `algbw = S ÷ t = ${nf(S)} × 2<sup>20</sup> байт ÷ ${t} мс = ${a} ГБ/с. busbw = algbw × 2(n − 1) ÷ n = ${a} × ${nf(2 * (n - 1) / n, 3)} = ${b} ГБ/с: в кольцевом all-reduce столько должен выдерживать канал каждой видеокарты, и это число можно сравнивать со скоростью канала при любом n.`,
  bbrec: (a, b, s) => `В записи главы 15 восемь видеокарт при 1 ГиБ: algbw ${a} ГБ/с, busbw ${b} ГБ/с, время ${s} мс.`,
  sgq: (S, a, b) => `Копирование ${nf(S)} МиБ с видеокарты A на видеокарту B без доступа к памяти соседа идёт через закреплённый буфер на хосте: сначала устройство → хост со скоростью ${a} ГБ/с, затем хост → устройство со скоростью ${b} ГБ/с, одно после другого.`,
  sgh: ['мс', 'ГБ/с'],
  sgok: (S, a, b, ms, r) => `Время ${nf(S)} × 2<sup>20</sup> байт × (1 ÷ ${a} + 1 ÷ ${b}) с/ГБ = ${ms} мс. Скорость S ÷ t = ${r} ГБ/с, меньше скорости каждого из двух каналов: при последовательных половинах складываются обратные величины скоростей.`,
  sgrec: (h, d, m, g) => `С записанными в главе 10 скоростями (хост → устройство ${h} ГБ/с, устройство → хост ${d} ГБ/с) модель даёт ${m} ГБ/с; копирование 1 ГиБ между картами в записи главы 15 — ${g} ГБ/с.`,
  /* scoreboard */
  predNone: 'В этом браузере пока нет прогнозов. Они появятся, когда вы ответите на блок «Предскажите» в любой главе.',
  predLoad: 'Читаю главы…', chap: 'Глава', made: 'сделано', right: 'верно', open: 'открыть',
  predNoPage: 'страница главы недоступна',
  predOff: 'Не удалось загрузить главы. Если страница открыта с диска, откройте её через HTTP-сервер. Ваши прогнозы:',
  predSum: (m, r) => `Сделано прогнозов: ${m}, верных: ${r}.`,
  /* 5, occupancy */
  o5q: R => `SM архитектуры Turing имеет 65 536 регистров и вмещает не больше 32 варпов и 16 блоков. Ядро запускается блоками по 256 потоков, использует R = ${R} ${pl(R, 'регистр', 'регистра', 'регистров')} на поток и не использует разделяемую память.`,
  o5h: ['Блоков', 'Занятость'],
  o5ok: (R, lr, bl, occ, lim) => `Блок — это 8 варпов. Варпы допускают 32 ÷ 8 = 4 блока, регистры — 65 536 ÷ (256 × ${R}) = ${nf(65536 / (256 * R), 2)}, то есть ${lr} ${pl(lr, 'блок', 'блока', 'блоков')}, а предел числа блоков — 16. Помещается наименьшее: ${bl} ${pl(bl, 'блок', 'блока', 'блоков')}, ${bl * 8} из 32 варпов, занятость ${occ}%. Ограничивают ${lim}. Меньшая занятость не всегда медленнее, см. <a href="reduction.html#occupancy">главу 5</a>.`,
  o5lim: {w: 'варпы', r: 'регистры', wr: 'и варпы, и регистры'},
  /* 7, FP16 gap */
  f7q: S => `FP16 хранит 11 значащих битов. Текущая сумма в FP16 достигла S = ${nf(S)}. (1) Каков шаг между соседними числами FP16 рядом с S? (2) Произведение меньше какого значения при сложении с суммой теряется целиком?`,
  f7h: ['Шаг', 'Порог'],
  f7ok: (S, e, g) => `Рядом с ${nf(S)} числа FP16 лежат между 2<sup>${e}</sup> = ${nf(2 ** e)} и 2<sup>${e + 1}</sup> с шагом 2<sup>${e}</sup> ÷ 2<sup>10</sup> = ${ex2(g)}. Сумма округляется до ближайшего числа FP16, поэтому произведение меньше ${ex2(g / 2)}, половины шага, её не меняет. Если произведения прибавляются по одному, сумма 4096 произведений чисел из [0, 1) дорастает в среднем до 4096 × ¼ = 1024, где шаг равен 1, и каждое произведение меньше 0,5 пропадает. Что это делает с ошибкой, глава 7 измеряет.`,
  gateP: (pg, ids, ch) => ids.length > 1 ? `Здесь видны ответы на вопросы «Предскажите» главы ${ch}, <a href="${pg}#${ids[0]}">первый</a> и <a href="${pg}#${ids[1]}">второй</a>, поэтому сначала ответьте на них.` : `Здесь виден ответ на <a href="${pg}#${ids[0]}">вопрос «Предскажите» главы ${ch}</a>, поэтому сначала ответьте на него.`,
} : {
  check: 'Check', next: 'Another one', newVar: 'New variant:', yours: (v, ok, r) => ok ? `your answer ${v}, right` : `your answer ${v}, wrong (${r})`, reset: 'Start over', solved: 'solved', of: 'of',
  exSolved: 'graded items solved', firstTry: 'right on the first try', shownN: n => n === 1 ? 'answer shown' : 'answers shown', preds: n => n === 1 ? 'prediction in chapters' : 'predictions in chapters',
  forget: 'Forget my answers', forgetQ: 'Remove your exercise answers, your answers to the front page\'s questions, your predictions in the chapters, the chapter 9 quiz and the chapter 8 softmax measurement from this browser?',
  forgetYes: 'Remove', forgetNo: 'Keep', forgot: 'Answers removed.',
  show: 'Show the answer', shownH: 'The answer.', late: 'But the answer to this variant was shown, so it does not count. Another one gives a new variant.',
  lateMC: 'But the answer was shown, so it does not count.',
  tryShow: 'Try again, or press Show the answer.', tryMC: 'Pick another option, or press Show the answer.',
  low: 'too low', high: 'too high', wrongPick: 'not this one', fieldOk: 'right',
  before: 'You solved this exercise earlier in this browser. Another one gives a new variant.', beforeMC: 'Solved earlier in this browser.',
  num: 'Enter a number.', both: 'Answer every question.', all: 'Choose an answer on every line.',
  keyOff: '(the exercises page could not be read)', keyMiss: '(this question is not on the exercises page)',
  g1q: (n, b) => `A saxpy kernel handles n = ${nf(n)} ${pl(n, 'element', 'elements')}, one per thread, in blocks of ${b} threads: <code>saxpy&lt;&lt;&lt;blocks, ${b}&gt;&gt;&gt;(n, a, x, y)</code>.`,
  g1h: ['Blocks', 'Threads past the end', 'Waves'],
  g1ok: (n, b, bl, idle, k, wave, w, last) => `Blocks ⌈${nf(n)} / ${b}⌉ = ${nf(bl)}. They hold ${nf(bl * b)} threads, ${nf(idle)} of them past the end of the array, switched off by <code>if (i &lt; n)</code>. An SM holds min(16, 1024 / ${b}) = ${k} ${pl(k, 'block', 'blocks')}, so a wave is 68 × ${k} = ${nf(wave)} blocks and the grid needs ${nf(w)} ${pl(w, 'wave', 'waves')}` + (w > 1 && last ? `. The last one has ${nf(last)} ${pl(last, 'block', 'blocks')}.` : '.'),
  e1q: c => `A block of 128 threads (4 warps) runs <code>if (${esc(c)}) { 10 instructions } else { 10 instructions }</code>.`,
  e1h: ['Diverging warps', 'Instructions'],
  warp: 'warp', div: 'diverges', uni: 'uniform',
  e1ok: (d, n) => `Diverging warps: ${d} of 4. Each diverging warp executes both branches, so the instruction count is 4 × 10 + ${d} × 10 = ${n}. Below is the mask of each warp, with copper for then and teal for else.`,
  e2q: (t, e) => `Pointer <code>${t}* p</code> is aligned to 256 bytes, <code>i</code> is the thread's lane (0…31). Each thread reads <code>${esc(e)}</code>.`,
  e2h: ['Sectors'],
  e2fb: (s, u, m) => `Sectors: ${s}. The warp moves ${m} bytes, of which ${u} are used (${nf(u / m * 100)}%).`,
  e2rec: (s, g, g1) => `Chapter 3 recorded the copy with stride ${s} at ${g} GB/s, against ${g1} GB/s at stride 1.`,
  e2off: (o, g, g1) => `With an offset of ${o} ${pl(o, 'element', 'elements')} the recorded run gives ${g} GB/s, against ${g1} GB/s without it. One extra sector per warp costs almost nothing.`,
  e2al: (o, g, g1) => `An offset of ${o} ${pl(o, 'element', 'elements')} keeps the warp on sector boundaries, and the recorded run gives ${g} GB/s against ${g1} GB/s without it.`,
  e3qa: (w, r, c) => `<code>__shared__ float t[32][${w}];</code> Which bank holds <code>t[${r}][${c}]</code>?`,
  e3qb: a => `A word at byte offset <code>${a}</code> in shared memory. Which bank is it in?`,
  e3qc: (d, e) => `${d} Each lane (0…31) reads <code>${esc(e)}</code>. What is the conflict degree (how many passes the banks need)?`,
  e3ha: ['Bank'], e3hb: ['Degree'],
  e3fa: (i, b) => `Word index ${i}, bank = ${i} mod 32 = ${b}.`,
  e3fb: d => (d === 1 ? 'Degree 1, because no bank is asked for two different words (the same word is broadcast to every reader, which is not a conflict).' : `Degree ${d}, a ${d}-way bank conflict, because the busiest bank holds ${d} different words (the same word is broadcast to every reader, which is not a conflict).`) + ' Below is the number of different words in each bank.',
  e3rec: (s, x) => `Recorded in chapter 4: stride ${s} takes ${x} times as long as stride 1.`,
  afterPred: ch => `The recorded value appears after chapter ${ch}'s Predict.`, showRec: 'Show the record',
  ordHint: 'Press the kernels in order, fastest first.', ordPick: 'Your order', ordCheck: 'Check the order',
  ordOk: 'Your order matches the record (times within 3% of each other count as equal).',
  ordNo: k => `${k} of 4 positions match.`, ordShown: 'The recorded order, fastest first:',
  ms: 'ms', model: 'model', rec: 'recorded',
  t6q: (n, T) => `C = A·B for n × n <code>float</code> matrices, n = ${nf(n)}, with the shared-memory tile kernel of chapter 6 and T × T tiles, T = ${T}.`,
  t6h: ['Loads per FMA', 'DRAM traffic'],
  t6ok: (T, x, gb, ms) => `A block loads a T × T tile of A and one of B for each step of k, and every number is used T times, so the 2 loads per FMA become 2 / T = 2 / ${T} = ${x}. Every number of A and B is read n / T times: 2 · n² · (n / T) · 4 bytes = ${gb} GB. At 616 GB/s that takes at least ${ms} ms.`,
  t6rec: (ms, b) => `In chapter 6 the kernel with 32 × 32 tiles took ${ms} ms at n = 2048. Its DRAM traffic alone, with no cache, would take ${b} ms at 616 GB/s.`,
  c8q: ops => `A chain of element-wise operations on <code>float</code> vectors, one kernel per operation:<br>${ops}`,
  c8h: ['Bytes, separate kernels', 'Bytes, fused'],
  c8ok: (u, f, parts, rd) => `Separately, every kernel reads its inputs and writes its result: ${parts} = ${u} bytes per element. Fused, only the input arrays (${rd}) and the result touch memory: ${f} bytes. On the memory roof the fused chain is ${nf(u / f, 2)} times faster.`,
  c8rec: (u, f) => `For the recorded chain <code>y = gelu(x * w + b)</code> the program of chapter 8 counts ${u} and ${f} bytes per element.`,
  e6k: 'Kernel', e6F: 'floating-point operations', e6B: 'bytes (minimum, from the code)', e6t: 'time',
  e6h: ['Intensity', 'Roof'],
  e6a: 'Arithmetic intensity, FLOP/byte', e6b: 'Which roof is above this point?', mem: 'memory', cmp: 'compute',
  e6fb: (i, g, roof, pct, mb) => `Intensity ${i} FLOP/byte. The kernel reaches ${g} GFLOP/s, and the roof at this intensity is ${roof} GFLOP/s (${pct}%). The roof above the point is ${mb ? 'memory bandwidth' : 'compute'}.`,
  e6q: (i, mb) => `Intensity ${i} FLOP/byte. The roof above the point is ${mb ? 'memory bandwidth' : 'compute'}. The share of the roof appears after you answer chapter 9's quiz.`,
  e6naive: pct => ` But at ${pct}% of that roof the kernel is mostly waiting. It moves far more than the minimum bytes, because every element is read many times.`,
  axI: 'FLOP/byte', axP: 'GFLOP/s', roofL: 'roof (datasheet, about)',
  e7q: (c, h, k, d) => `There are ${c} chunks, and each needs a copy to the GPU of ${h} ms, a kernel of ${k} ms and a copy back of ${d} ms. Copy in, kernel and copy out run on three different engines.`,
  e7h: ['One stream', 'Pipelined'],
  e7fb: (s, p) => `In order: ${s} ms. Pipelined, the first chunk passes all three stages, and after it each further chunk is held up by the longest stage, which gives ${p} ms.`,
  e7rec: (a, b, x) => `Recorded in chapter 10: one stream ${a} ms, four streams ${b} ms, ${x} times faster.`,
  rows: ['in', 'kernel', 'out'],
  e8q: s => `The scores of one row, arriving one at a time: <code>${s}</code>. Online softmax keeps a running maximum m and a sum l = Σ exp(xⱼ − m).`,
  e8h: ['l'],
  e8fb: 'When the maximum rises, the old sum is multiplied by exp(m − m′). The steps:',
  e9h: k => `${k} of 6 lines right.`,
  e9gate: 'This shows the answer to <a href="backend.html#p-exit">chapter 12\'s Predict</a>, so answer it first.', e9open: 'Show anyway',
  e9fb: 'PTX: lowercase mnemonics with type suffixes, virtual registers %r, %f, %p. SASS: uppercase mnemonics, physical registers R0…R254 and RZ, and the constant bank c[0x0][…].',
  predNone: 'No predictions in this browser yet. They appear here once you answer a Predict block in any chapter.',
  predLoad: 'Reading the chapters…', chap: 'Chapter', made: 'made', right: 'right', open: 'open',
  predNoPage: 'chapter page not available',
  predOff: 'Could not load the chapters. If you opened this page from disk, serve it over HTTP instead. Your predictions:',
  predSum: (m, r) => `Predictions made: ${m}, right: ${r}.`,
  /* 5, occupancy */
  o5q: R => `A Turing SM has 65,536 registers and holds at most 32 warps and 16 blocks. A kernel runs blocks of 256 threads, uses R = ${R} registers per thread and no shared memory.`,
  o5h: ['Blocks', 'Occupancy'],
  o5ok: (R, lr, bl, occ, lim) => `A block is 8 warps. The warps allow 32 ÷ 8 = 4 blocks, the registers 65,536 ÷ (256 × ${R}) = ${nf(65536 / (256 * R), 2)}, so ${lr} block${lr === 1 ? '' : 's'}, and the block limit is 16. The smallest wins: ${bl} block${bl === 1 ? '' : 's'}, ${bl * 8} of 32 warps, an occupancy of ${occ}%. The limit that binds is ${lim}. Lower occupancy is not always slower, see <a href="reduction.html#occupancy">chapter 5</a>.`,
  o5lim: {w: 'the warps', r: 'the registers', wr: 'both the warps and the registers'},
  /* 7, FP16 gap */
  f7q: S => `FP16 keeps 11 significant bits. A running sum kept in FP16 has reached S = ${nf(S)}. (1) What is the gap between neighbouring FP16 numbers near S? (2) Below what size is a product lost entirely when it is added to the sum?`,
  f7h: ['Gap', 'Threshold'],
  f7ok: (S, e, g) => `Near ${nf(S)} the FP16 numbers lie between 2<sup>${e}</sup> = ${nf(2 ** e)} and 2<sup>${e + 1}</sup>, 2<sup>${e}</sup> ÷ 2<sup>10</sup> = ${ex2(g)} apart. The sum is rounded to the nearest FP16 number, so a product below ${ex2(g / 2)}, half the gap, leaves it unchanged. If the products are added one at a time, a sum of 4096 products of numbers in [0, 1) grows to about 4096 × ¼ = 1024 on average, where the gap is 1, so every product below 0.5 vanishes. Chapter 7 measures what this does to the error.`,
  /* 14 */
  sbq: (k, t, b) => `A Hillis–Steele scan of n = 2<sup>${k}</sup> elements of type <code>${t}</code> (${b} bytes each): every step is a kernel launch that reads the whole array and writes the whole array.`,
  sbh: ['Launches', 'MB'],
  sbok: (k, n, b, mb, one) => `There are log₂ n = ${k} steps, one launch each. Each pass reads and writes n × ${b} bytes: ${k} × 2 × ${nf(n)} × ${b} = ${mb} MB (1 MB = 10<sup>6</sup> bytes). A one-pass scan such as CUB's moves ${one} MB, ${k} times less.`,
  sbrec: (k, g, gp, c) => `In chapter 14's record at n = 2<sup>${k}</sup>, Hillis–Steele runs at ${g} GB/s counted as one pass, so ${gp} GB/s over all ${k} passes, and CUB at ${c} GB/s.`,
  svq: ls => `Thirty-two rows of a sparse matrix have these lengths (nonzeros): <code>${ls}</code>. In the scalar SpMV kernel they go to one warp, a row per lane. In the vector kernel each row goes to a warp of its own, whose lanes take every 32nd element.`,
  svh: ['Warp iterations, scalar', 'Warp iterations, vector'],
  svok: (mx, sum, pc, vec) => `Scalar: the warp loops until its longest row is done, ${mx} ${mx === 1 ? 'iteration' : 'iterations'}. Of its ${nf(32 * mx)} lane slots, ${nf(sum)} do useful work (${pc}%). Vector: a row of length l takes ⌈l / 32⌉ iterations of its warp, ${nf(vec)} in all. The count covers instruction issue only; the two kernels also access memory differently (chapter 3).`,
  svrec: (s, v) => `In chapter 14's record the scalar kernel took ${s} ms on the power-law matrix and the vector kernel ${v} ms.`,
  stq: (N, t, p, f) => `One sweep of a ${p}-point stencil over a ${nf(N)} × ${nf(N)} grid of <code>${t}</code>: ${f} floating-point operations per point. Each value is read from DRAM once and written once.`,
  sth: ['FLOP per byte', 'ms'],
  stok: (f, b, I, c, ms) => `Bytes per point 2 × ${b} = ${2 * b}, intensity ${f} ÷ ${2 * b} = ${I} FLOP per byte, far left of the ridge point. Memory sets the time: 2 × ${b} bytes × N² ÷ ${c} GB/s = ${ms} ms at the copy rate in chapter 14's record.`,
  strec: (ms, m) => `In chapter 14's record the 5-point sweep over a 4096 × 4096 float grid took ${ms} ms, and the same formula gives ${m} ms.`,
  stnone: 'The copy rate comes from chapter 14\'s record, which did not load.',
  stcp: c => `Chapter 14's program measured the device-to-device copy at ${c} GB/s.`,
  /* 15 */
  bbq: (n, S, t) => `An all-reduce of a buffer of ${nf(S)} MiB on each of ${n} GPUs took ${t} ms.`,
  bbh: ['algbw, GB/s', 'busbw, GB/s'],
  bbok: (S, t, a, n, b) => `algbw = S ÷ t = ${nf(S)} × 2<sup>20</sup> bytes ÷ ${t} ms = ${a} GB/s. busbw = algbw × 2(n − 1) ÷ n = ${a} × ${nf(2 * (n - 1) / n, 3)} = ${b} GB/s, the rate each GPU's link must sustain in a ring all-reduce, which can be compared with a link's rate whatever n is.`,
  bbrec: (a, b, s) => `In chapter 15's record, eight GPUs at 1 GiB: algbw ${a} GB/s, busbw ${b} GB/s, ${s} ms.`,
  sgq: (S, a, b) => `A copy of ${nf(S)} MiB from GPU A to GPU B without peer access goes through a pinned buffer on the host: device to host at ${a} GB/s, then host to device at ${b} GB/s, one after the other.`,
  sgh: ['ms', 'GB/s'],
  sgok: (S, a, b, ms, r) => `Time ${nf(S)} × 2<sup>20</sup> bytes × (1 ÷ ${a} + 1 ÷ ${b}) s/GB = ${ms} ms. Rate S ÷ t = ${r} GB/s, below either link's rate: when the halves run one after the other, the inverses of the rates add.`,
  sgrec: (h, d, m, g) => `With the rates recorded in chapter 10 (host to device ${h} GB/s, device to host ${d} GB/s) the model gives ${m} GB/s; a 1 GiB copy between GPUs in chapter 15's record ran at ${g} GB/s.`,
  gateP: (pg, ids, ch) => ids.length > 1 ? `This shows the answers to chapter ${ch}'s Predicts, <a href="${pg}#${ids[0]}">the first</a> and <a href="${pg}#${ids[1]}">the second</a>, so answer them first.` : `This shows the answer to <a href="${pg}#${ids[0]}">chapter ${ch}'s Predict</a>, so answer it first.`,
};

/* the exercises, one per chapter, and the graded items of each (kept as gft.ex.<item>) */
const GROUPS = [['workers', ['grid']], ['warp', ['warp']], ['memory', ['sectors']], ['shared', ['bank', 'degree']],
  ['reduction', ['fix', 'order-red', 'occ']], ['matmul', ['tiles', 'tile-sync']], ['tensor', ['fp16-gap', 'order-ten']], ['fusion', ['chain']],
  ['profiling', ['roofline']], ['async', ['pipe']], ['attention', ['softmax', 'softmax-why']], ['backend', ['ptx', 'ffma']],
  ['races', ['race-line', 'race-mem', 'half-barrier', 'hist-fix']],
  ['patterns', ['scan-bytes', 'hist-choice', 'spmv-warp', 'stencil-roof']], ['multigpu', ['topo', 'busbw', 'staged']]];
const EX = GROUPS.flatMap(g => g[1]);
/* Round 5 replaced three questions with new ones under new names (err -> fp16-gap, race-fix -> half-barrier,
   counter -> hist-fix). Once per browser, remove what was kept for the old ones, so it neither credits nor locks
   anything; the marker gft.ex.v records that this ran. */
if (store('ex.v') !== 2) {
  const old = ['err', 'race-fix', 'counter'];
  G.forget(k => old.some(n => k === 'ex.' + n || k.startsWith('ex.' + n + '.')));
  store('ex.v', 2);
}

const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const pick = a => a[rnd(0, a.length - 1)];
const shuffle = a => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = rnd(0, i); [b[i], b[j]] = [b[j], b[i]]; } return b; };
/* a number typed by the reader: spaces and a decimal comma allowed, and a fraction such as 1/16 */
const num = el => {
  const s = String(el.value).replace(/\s/g, '').replace(',', '.'), m = s.match(/^(-?[\d.]+)\/([\d.]+)$/);
  const v = m ? parseFloat(m[1]) / parseFloat(m[2]) : (/^-?[\d.]+(e-?\d+)?$/i.test(s) ? parseFloat(s) : NaN);
  return Number.isFinite(v) ? v : null;
};
const close = (a, b, rel = .02, abs = 1e-9) => a !== null && Math.abs(a - b) <= Math.max(abs, Math.abs(b) * rel);
const recTag = () => `<span class="tag rec">${G.t('recorded')}</span>`;
const modTag = () => `<span class="tag mod">${G.t('model')}</span>`;
const L32 = Array.from({length: 32}, (_, i) => i);
/* draw a new variant whose question differs from the last one */
const fresh1 = (make, key) => {
  let q, k = 0;
  if (fresh1.one) { q = make(); fresh1.same = key(q) === fresh1.last[key.name]; }  // a seeded draw: one try, seeded() retries the seed
  else do { q = make(); } while (key(q) === fresh1.last[key.name] && ++k < 20);
  fresh1.last[key.name] = key(q); return q;
};
fresh1.last = {};
/* A variant survives a reload: each exercise keeps the seed of its current variant (gft.ex.<name>.seed) and draws it
   again from that seed; "Another one" draws a new seed. Math.random is replaced only while the variant is drawn. */
const mul32 = a => () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
function seeded(name, fresh, fn) {
  const run = s => { const keep = Math.random; Math.random = mul32(s); fresh1.one = true; fresh1.same = false; try { fn(); } finally { Math.random = keep; fresh1.one = false; } };
  let sd = fresh ? null : store('ex.' + name + '.seed');
  if (typeof sd === 'number') { run(sd); return sd; }
  /* a new variant: try seeds until the first draw differs from the variant on screen, so the seed alone reproduces it */
  for (let k = 0; k < 20; k++) {
    const last = Object.assign({}, fresh1.last);
    sd = Math.floor(Math.random() * 2147483647); run(sd);
    if (!fresh1.same) break;
    fresh1.last = last;
  }
  store('ex.' + name + '.seed', sd);
  return sd;
}

/* feedback line */
/* a feedback box is a status region: when it was hidden, show it empty first and write a moment later, so a screen
   reader that only watches regions already on the page still announces the text */
function put(el, cls, html) {
  const was = el.hidden; el.hidden = false; el.className = cls;
  if (!was) { el.innerHTML = html; return; }
  el.innerHTML = ''; clearTimeout(el._t); el._t = setTimeout(() => { el.innerHTML = html; }, 60);
}
function fb(el, ok, html) { put(el, 'fb ' + (ok ? 'ok' : 'no'), `<b>${ok ? G.t('right') : G.t('notQuite')}</b> ${html}`); }
function say(el, html) { put(el, 'fb', html); }

/* a recorded sentence that answers a chapter's Predict shows only once that Predict is answered, like the orderings */
/* until the Predict is answered the record waits behind a button, so it can still be opened when the answer cannot be
   read (storage blocked, another browser) */
const GPR = [];
const later = (ch, html) => { GPR.push(html); return `<span class="gp">${S.afterPred(ch)} <button class="btn sm" type="button" data-gp="${GPR.length - 1}">${esc(S.showRec)}</button></span>`; };
document.addEventListener('click', e => { const b = e.target.closest('[data-gp]'); if (!b) return; const sp = b.closest('.gp'); sp.innerHTML = GPR[+b.dataset.gp]; land(sp); });
const gp = (id, ch, html) => G.answered(id) ? html : later(ch, html);
/* the tag goes with the value: a placeholder carries none */
const gpr = (id, ch, html) => G.answered(id) ? `${recTag()} ${html}` : later(ch, `${recTag()} ${html}`);

/* ---------- progress: solved, shown, first try ---------- */
const isSolved = n => !!store('ex.' + n);
const ST = {};
const item = n => ST[n] || (ST[n] = {shown: false});
/* a question without variants stays shown once its answer was shown, also after a reload */
const fixedItem = n => { ST[n] = {shown: !!store('ex.' + n + '.shown')}; };
function freshItem(n) { ST[n] = {shown: false}; }
/* grade one try; returns 'ok' (counted), 'late' (right, but its answer was shown) or 'no' */
function grade(n, ok) {
  if (store('ex.' + n + '.first') === null) store('ex.' + n + '.first', ok ? 1 : 0);
  if (ok && !item(n).shown) store('ex.' + n, 1);
  progress();
  return ok ? (item(n).shown ? 'late' : 'ok') : 'no';
}
function reveal(n) {
  item(n).shown = true;
  if (store('ex.' + n + '.first') === null) store('ex.' + n + '.first', 0);
  store('ex.' + n + '.shown', 1);  // kept across "Another one": the count of shown answers only grows
  progress();
}
const predKeys = () => G.storedKeys('pred.').map(k => k.slice(5));
function progress() {
  const el = $('xProg'); if (!el) return;
  const n = EX.filter(isSolved).length, f = EX.filter(k => store('ex.' + k + '.first') === 1).length;
  const sh = EX.filter(k => store('ex.' + k + '.shown')).length;
  el.innerHTML = `<div><b>${n} / ${EX.length}</b>${S.exSolved}</div><div><b>${f}</b>${S.firstTry}</div><div><b>${sh}</b>${S.shownN(sh)}</div><div><b>${predKeys().length}</b>${S.preds(predKeys().length)}</div>`;
  document.querySelectorAll('[data-ex-mark]').forEach(a => {
    const parts = a.dataset.exMark.split(' '), k = parts.filter(isSolved).length;
    a.querySelector('.st').textContent = `${k} / ${parts.length}`;
    a.classList.toggle('done', k === parts.length);
  });
}
function enter(inputs, go) { inputs.forEach(i => i && i.addEventListener('keydown', e => { if (e.key === 'Enter') go(); })); }
const showBtn = after => { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn'; b.textContent = S.show; b.hidden = true; after.appendChild(b); return b; };
/* the button that was pressed hides itself: keep keyboard focus on the answer it revealed */
const land = el => { if (!el) return; el.setAttribute('tabindex', '-1'); el.focus({preventScroll: true}); };

/* hints after a wrong try: each field, right or which direction; never the value */
function hints(labels, vals, want, oks) {
  return labels.map((l, i) => `${l}: ${oks[i] ? S.fieldOk : typeof want[i] !== 'number' ? S.wrongPick : vals[i] < want[i] ? S.low : S.high}`).join('; ') + '.';
}

/* A numeric exercise: o = {name, check, next, fb, inputs: [ids], labels, gen(), want() -> [values], same(i, v, w),
   worked() -> html shown when right or shown, figure(on) draws or clears what holds the answer} */
function numeric(o) {
  const C = $(o.check), N = o.next ? $(o.next) : null, F = $(o.fb), ins = o.inputs.map(id => $(id));
  const B = showBtn(C.parentElement);
  const fig = on => o.figure && o.figure(on);
  const Q = (C.closest('.panel') || document).querySelector('.q');
  if (Q && Q.id) ins.forEach(i => i.setAttribute('aria-describedby', Q.id));
  let seed;
  const start = fresh => {
    seed = seeded(o.name, fresh, o.gen); freshItem(o.name); ins.forEach(i => { i.value = ''; i.removeAttribute('aria-invalid'); }); F.hidden = true; B.hidden = true; fig(false);
    if (fresh && Q) G.say(S.newVar + ' ' + Q.innerText);
    if (store('ex.' + o.name + '.shownSeed') === seed) item(o.name).shown = true;  // its answer was shown before the reload
    if (isSolved(o.name)) say(F, S.before);
  };
  const go = () => {
    const v = ins.map(num);
    if (v.some(x => x === null)) { say(F, ins.length > 1 ? S.both : S.num); return; }
    const w = o.want(), oks = v.map((x, i) => o.same ? o.same(i, x, w[i]) : x === w[i]), ok = oks.every(Boolean), r = grade(o.name, ok);
    ins.forEach((i, k) => { if (oks[k]) i.removeAttribute('aria-invalid'); else i.setAttribute('aria-invalid', 'true'); });
    if (ok) { fb(F, true, o.worked() + (r === 'late' ? ' ' + S.late : '')); fig(true); B.hidden = true; }
    else { fb(F, false, hints(o.labels, v, w, oks) + (item(o.name).shown ? '' : ' ' + S.tryShow)); fig(item(o.name).shown); B.hidden = item(o.name).shown; }
  };
  B.addEventListener('click', () => { reveal(o.name); store('ex.' + o.name + '.shownSeed', seed); say(F, `<b>${S.shownH}</b> ` + o.worked()); fig(true); B.hidden = true; land(F); });
  C.addEventListener('click', go); if (N) N.addEventListener('click', () => start(true)); enter(ins, go);
  start(false);
}

/* ---------- multiple choice blocks written in the page: .mc[data-right][data-ex] ---------- */
function mcs() {
  document.querySelectorAll('.mc').forEach(box => {
    const n = box.dataset.ex, f = box.querySelector('.fb'), opts = box.querySelector('.opts');
    fixedItem(n);
    const B = document.createElement('div'); B.className = 'row'; opts.after(B); const sb = showBtn(B);
    let cur = null;
    const paint = (o, showRight) => {
      const right = box.dataset.right;
      box.querySelectorAll('.opts .btn').forEach(x => {
        x.classList.toggle('on', x.dataset.o === o);
        x.classList.toggle('right', showRight && x.dataset.o === right);
        x.classList.toggle('wrong', x.dataset.o === o && o !== right);
        x.setAttribute('aria-pressed', x.dataset.o === o);
      });
    };
    const why = list => box.querySelectorAll('.why').forEach(w => { w.hidden = !list.includes(w.dataset.o); });
    opts.addEventListener('click', e => {
      const b = e.target.closest('.btn'); if (!b) return;
      const o = cur = b.dataset.o, right = box.dataset.right, ok = o === right, r = grade(n, ok);
      if (ok) { paint(o, true); why([o, '*']); if (f) { f.hidden = false; f.className = 'fb ok'; f.innerHTML = `<b>${G.t('right')}</b>` + (r === 'late' ? ' ' + S.lateMC : ''); } sb.hidden = true; }
      else {
        const sh = item(n).shown; paint(o, sh); why(sh ? [o, '*', right] : [o]);
        if (f) { f.hidden = false; f.className = 'fb no'; f.innerHTML = `<b>${G.t('notQuite')}</b>` + (sh ? '' : ' ' + S.tryMC); }
        sb.hidden = sh;
      }
    });
    sb.addEventListener('click', () => {
      const right = box.dataset.right; reveal(n); paint(cur, true); why([cur, '*', right]);
      const rb = box.querySelector(`.opts .btn[data-o="${right}"] b`);
      if (f) say(f, `<b>${S.shownH}</b> ${esc(rb ? rb.textContent : right.toUpperCase())}`);
      sb.hidden = true; land(f);
    });
    if (isSolved(n) && box.dataset.right) { paint(box.dataset.right, true); why([box.dataset.right, '*']); if (f) say(f, S.beforeMC); }
  });
}

/* ---------- 1. grid, blocks and waves ---------- */
function g1() {
  if (!$('g1Q')) return;
  let q;
  const gen = () => {
    q = fresh1(() => {
      const b = pick([32, 64, 128, 256, 512, 1024]), n = Math.round(10 ** (3 + Math.random() * 3.5)) + rnd(1, 99);
      const bl = Math.ceil(n / b), k = Math.min(16, Math.floor(1024 / b)), wave = 68 * k, w = Math.ceil(bl / wave);
      return {n, b, bl, idle: bl * b - n, k, wave, w, last: bl - (w - 1) * wave};
    }, function g1k(x) { return x.n + '/' + x.b; });
    $('g1Q').innerHTML = S.g1q(q.n, q.b);
  };
  numeric({name: 'grid', check: 'g1C', next: 'g1N', fb: 'g1F', inputs: ['g1A', 'g1B', 'g1W'], labels: S.g1h, gen,
    want: () => [q.bl, q.idle, q.w],
    worked: () => S.g1ok(q.n, q.b, q.bl, q.idle, q.k, q.wave, q.w, q.last) + ` ${modTag()}`});
}

/* ---------- 2. divergence ---------- */
const E1T = [
  () => { const K = pick([16, 32, 40, 64, 100]); return {c: `threadIdx.x < ${K}`, f: t => t < K}; },
  () => { const g = pick([1, 4, 16, 32, 64]); return {c: `(threadIdx.x / ${g}) & 1`, f: t => ((t / g | 0) & 1) === 1}; },
  () => { const m = pick([2, 8, 32, 64]); return {c: `threadIdx.x % ${m} == 0`, f: t => t % m === 0}; },
  () => { const w = rnd(0, 3); return {c: `(threadIdx.x >> 5) == ${w}`, f: t => (t >> 5) === w}; },
  () => ({c: 'blockIdx.x % 2 == 0', f: () => true}),
];
function e1() {
  if (!$('e1Q')) return;
  let q;
  const gen = () => {
    q = fresh1(() => pick(E1T)(), function e1k(x) { return x.c; });
    const ws = [0, 1, 2, 3].map(w => L32.map(l => q.f(w * 32 + l)));
    q.ws = ws; q.d = ws.filter(m => m.some(Boolean) && !m.every(Boolean)).length; q.n = 40 + 10 * q.d;
    $('e1Q').innerHTML = S.e1q(q.c);
  };
  numeric({name: 'warp', check: 'e1C', next: 'e1N', fb: 'e1F', inputs: ['e1A', 'e1B'], labels: S.e1h, gen,
    want: () => [q.d, q.n], worked: () => S.e1ok(q.d, q.n),
    figure: on => { $('e1M').innerHTML = !on ? '' : q.ws.map((m, w) => { const dv = m.some(Boolean) && !m.every(Boolean); return `<div class="mrow"><span>${S.warp} ${w}</span><div class="cells">${m.map(v => `<i style="background:${v ? 'var(--cu)' : 'var(--te)'}"></i>`).join('')}</div><span class="${dv ? 'dv' : ''}">${dv ? S.div : S.uni}</span></div>`; }).join(''); }});
}

/* ---------- 3. sectors ---------- */
const TY = [{n: 'float', b: 4}, {n: 'double', b: 8}, {n: 'char', b: 1}];
function e2() {
  if (!$('e2Q')) return;
  let q;
  const gen = () => {
    q = fresh1(() => {
      const ty = pick([TY[0], TY[0], TY[1], TY[2]]), k = rnd(0, 3);
      let e, idx, x;
      if (k === 0) { const s = pick([1, 2, 3, 4, 8, 16, 32]); e = `p[i * ${s}]`; idx = l => l * s; x = {s}; }
      else if (k === 1) { const o = pick([1, 4, 8, 16]); e = `p[i + ${o}]`; idx = l => l + o; x = {o}; }
      else if (k === 2) { e = 'p[31 - i]'; idx = l => 31 - l; x = {}; }
      else { const d = pick([2, 4, 32]); e = `p[i / ${d}]`; idx = l => l / d | 0; x = {}; }
      const el = L32.map(idx), sec = new Set(el.map(v => (v * ty.b) >> 5));
      return Object.assign(x, {ty, e, sec: sec.size, used: new Set(el).size * ty.b});
    }, function e2k(x) { return x.ty.n + x.e; });
    $('e2Q').innerHTML = S.e2q(q.ty.n, q.e);
  };
  numeric({name: 'sectors', check: 'e2C', next: 'e2N', fb: 'e2F', inputs: ['e2A'], labels: S.e2h, gen,
    want: () => [q.sec],
    worked: () => {
      let h = S.e2fb(q.sec, q.used, q.sec * 32);
      const st = rec('03-coalescing_stride', 'stride'), of = rec('03-coalescing_stride', 'offset');
      if (q.ty.b === 4 && q.s && st) { const r = st.find(x => x.stride === q.s), r1 = st[0]; if (r) h +=  ' ' + gpr('p-stride', 3, S.e2rec(q.s, nf(r.gbps, 0), nf(r1.gbps, 0))); }
      if (q.ty.b === 4 && q.o && of) { const r = of.find(x => x.offset === q.o), r0 = of[0]; if (r) h +=  ' ' + gpr('p-offset', 3, (q.sec > 4 ? S.e2off : S.e2al)(q.o, nf(r.gbps, 0), nf(r0.gbps, 0))); }
      return h;
    }});
}

/* ---------- 4. banks ---------- */
function e3() {
  if (!$('e3Q')) return;
  let a, b;
  const genA = () => {
    a = fresh1(() => {
      if (Math.random() < .6) { const w = pick([32, 33]), r = rnd(1, 31), c = rnd(0, 31); return {i: r * w + c, html: S.e3qa(w, r, c)}; }
      const i = rnd(40, 2047); return {i, html: S.e3qb(i * 4)};
    }, function e3a(x) { return x.html; });
    a.bank = a.i % 32; $('e3Q').innerHTML = a.html;
  };
  const genB = () => {
    b = fresh1(() => {
      const k = rnd(0, 2);
      let d = '', e, w, x;
      if (k === 0) { const s = rnd(1, 33); d = '<code>__shared__ float s[1056];</code>'; e = `s[lane * ${s}]`; w = l => l * s; x = {s}; }
      else if (k === 1) { const W = pick([32, 33]), c = rnd(0, 31); d = `<code>__shared__ float t[32][${W}];</code>`; e = `t[lane][${c}]`; w = l => l * W + c; x = {}; }
      else { const q = pick([2, 4, 8]); d = '<code>__shared__ float s[64];</code>'; e = `s[lane / ${q}]`; w = l => l / q | 0; x = {}; }
      const per = L32.map(() => new Set());
      L32.forEach(l => { const v = w(l); per[v % 32].add(v); });
      x.h = per.map(p => p.size); x.deg = Math.max(...x.h); x.html = S.e3qc(d, e);
      return x;
    }, function e3b(x) { return x.html; });
    $('e3P').innerHTML = b.html;
  };
  numeric({name: 'bank', check: 'e3C', next: 'e3N', fb: 'e3F', inputs: ['e3A'], labels: S.e3ha, gen: genA,
    want: () => [a.bank], worked: () => S.e3fa(a.i, a.bank)});
  numeric({name: 'degree', check: 'e3D', next: 'e3M', fb: 'e3G', inputs: ['e3B'], labels: S.e3hb, gen: genB,
    want: () => [b.deg],
    worked: () => {
      let h = S.e3fb(b.deg);
      const r = rec('04-banks_banks', 'stride');
      if (b.s && r) { const x = r.find(p => p.stride === b.s); if (x) h +=  ' ' + gpr('p-bank', 4, S.e3rec(b.s, nf(x.ms / r[0].ms, 2))); }
      return h;
    },
    figure: on => {
      $('e3W').hidden = !on; if (!on) return;
      const mx = Math.max(...b.h, 1);
      $('e3H').innerHTML = b.h.map((n, i) => `<i title="${RU ? 'банк' : 'bank'} ${i}: ${n}" style="height:${Math.max(2, n / mx * 100)}%;background:${n === b.deg && b.deg > 1 ? 'var(--cu)' : 'var(--te)'}"></i>`).join('');
    }});
}

/* ---------- ordering by recorded time: .ord[data-prog][data-table][data-key][data-items][data-labels] ---------- */
function ords() {
  document.querySelectorAll('.ord').forEach(box => {
    const r = rec(box.dataset.prog, box.dataset.table); if (!r) return;
    /* the recorded order answers a chapter's Predict: fold the panel behind a note until it is answered */
    const pg = (box.dataset.predGate || '').split(' ').filter(Boolean), panel = box.closest('.panel') || box;
    if (pg.length && !pg.every(id => G.answered(id))) {
      panel.hidden = true;
      const nt = document.createElement('p'); nt.className = 'gated';
      nt.innerHTML = `<span>${S.gateP(box.dataset.predHref, pg, box.dataset.predCh)}</span> <button class="btn sm" type="button">${esc(S.e9open)}</button>`;
      nt.querySelector('button').onclick = () => { panel.hidden = false; nt.remove(); G.reveal(panel); };
      panel.before(nt);
    }
    const n = box.dataset.ex, items = box.dataset.items.split(','), labels = box.dataset.labels.split('|'), key = box.dataset.key;
    fixedItem(n);
    const ms = items.map(it => (r.find(x => String(x[key]) === it) || {}).ms);
    const order = [0, 1, 2, 3].sort((x, y) => ((x * 7 + 3) % 5) - ((y * 7 + 3) % 5));
    let seq = [];
    box.innerHTML = `<p class="lbl">${S.ordHint}</p><div class="row pool"></div><div class="lbl" style="margin-top:12px">${S.ordPick}</div><ol class="seqo"></ol>
      <div class="row ctl"><button class="btn pri chk" disabled>${S.ordCheck}</button><button class="btn rs">${S.reset}</button></div><div class="fb" hidden role="status"></div><div class="obars"></div>`;
    const pool = box.querySelector('.pool'), so = box.querySelector('.seqo'), chk = box.querySelector('.chk'), f = box.querySelector('.fb'), ob = box.querySelector('.obars');
    const sb = showBtn(box.querySelector('.ctl'));
    const truth = [0, 1, 2, 3].sort((x, y) => ms[x] - ms[y]);
    const draw = () => {
      pool.innerHTML = order.map(i => `<button class="btn" data-i="${i}" ${seq.includes(i) ? 'disabled' : ''}><code>${esc(labels[i])}</code></button>`).join('');
      so.innerHTML = seq.map(i => `<li><code>${esc(labels[i])}</code></li>`).join('');
      chk.disabled = seq.length < 4;
    };
    const barsOn = () => {
      const lab = document.createElement('div'); lab.className = 'lbl'; lab.innerHTML = recTag() + ' ' + S.ordShown;
      ob.innerHTML = ''; ob.appendChild(lab); const bb = document.createElement('div'); ob.appendChild(bb);
      const mn = Math.min(...ms);
      G.bars(bb, truth.map(i => ({label: `<code>${esc(labels[i])}</code>`, value: ms[i], cls: ms[i] === mn ? 'lo' : '', text: nf(ms[i], ms[i] < 1 ? 3 : 2) + ' ' + S.ms})));
    };
    /* a press rebuilds the pool: keep keyboard focus on the next button still free, or on Check */
    pool.addEventListener('click', e => {
      const b = e.target.closest('.btn'); if (!b || b.disabled) return;
      seq.push(+b.dataset.i); draw();
      const nx = pool.querySelector('.btn:not([disabled])'); (nx || chk).focus();
    });
    box.querySelector('.rs').addEventListener('click', () => { seq = []; f.hidden = true; if (!item(n).shown) ob.innerHTML = ''; draw(); });
    chk.addEventListener('click', () => {
      let ok = true;
      for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) if (ms[seq[i]] > ms[seq[j]] * 1.03) ok = false;
      const k = seq.filter((v, i) => v === truth[i]).length, res = grade(n, ok);
      if (ok) { fb(f, true, S.ordOk + (res === 'late' ? ' ' + S.late : '')); barsOn(); sb.hidden = true; }
      else { fb(f, false, S.ordNo(k) + (item(n).shown ? '' : ' ' + S.tryShow)); sb.hidden = item(n).shown; }
    });
    sb.addEventListener('click', () => { reveal(n); barsOn(); sb.hidden = true; say(f, `<b>${S.shownH}</b>`); land(f); });
    draw();
    if (isSolved(n)) say(f, S.beforeMC);
  });
}

/* ---------- 5. occupancy of a Turing SM, 256 threads per block, no shared memory ---------- */
function o5() {
  if (!$('o5Q')) return;
  let q;
  const gen = () => {
    q = fresh1(() => {
      const R = pick([32, 40, 64, 80, 96, 128, 168]), lw = 4, lr = Math.floor(Math.floor(65536 / (Math.ceil(R * 32 / 256) * 256)) / 8);
      const bl = Math.min(lw, lr, 16);
      return {R, lr, bl, occ: bl * 8 / 32 * 100, lim: lr < lw ? 'r' : lr === lw ? 'wr' : 'w'};
    }, function o5k(x) { return x.R; });
    $('o5Q').innerHTML = S.o5q(q.R);
  };
  numeric({name: 'occ', check: 'o5C', next: 'o5N', fb: 'o5F', inputs: ['o5A', 'o5B'], labels: S.o5h, gen,
    want: () => [q.bl, q.occ], same: (i, v, w) => close(v, w, .01, .5),
    worked: () => S.o5ok(q.R, q.lr, q.bl, nf(q.occ), S.o5lim[q.lim]) + ` ${modTag()}`});
}

/* ---------- 7. the gap of FP16 near a running sum ---------- */
function f7() {
  if (!$('f7Q')) return;
  let q;
  const gen = () => {
    q = fresh1(() => { const S = pick([100, 300, 600, 1500, 3000, 5000]), e = Math.floor(Math.log2(S)); return {S, e, g: 2 ** (e - 10)}; }, function f7k(x) { return x.S; });
    $('f7Q').innerHTML = S.f7q(q.S);
  };
  numeric({name: 'fp16-gap', check: 'f7C', next: 'f7N', fb: 'f7F', inputs: ['f7A', 'f7B'], labels: S.f7h, gen,
    want: () => [q.g, q.g / 2], same: (i, v, w) => close(v, w, .02),
    worked: () => S.f7ok(q.S, q.e, q.g) + ` ${modTag()}`});
}

/* ---------- 6. tiles in shared memory ---------- */
function t6() {
  if (!$('t6Q')) return;
  let q;
  const gen = () => {
    q = fresh1(() => {
      const n = pick([1024, 2048, 4096]), T = pick([8, 16, 32]), traffic = 2 * n ** 3 * 4 / T;
      return {n, T, x: 2 / T, gb: traffic / 1e9, ms: traffic / 616e9 * 1e3};
    }, function t6k(x) { return x.n + '/' + x.T; });
    $('t6Q').innerHTML = S.t6q(q.n, q.T);
  };
  numeric({name: 'tiles', check: 't6C', next: 't6N', fb: 't6F', inputs: ['t6A', 't6B'], labels: S.t6h, gen,
    want: () => [q.x, q.gb], same: (i, v, w) => close(v, w, .02),
    worked: () => {
      let h = `${modTag()} ` + S.t6ok(q.T, `1/${q.T / 2} = ${nf(q.x, 4)}`, nf(q.gb, 2), nf(q.ms, 1));
      const r = rec('06-matmul_matmul', 'kernels'), s = r && r.find(x => x.kernel === 'smem_tiles');
      if (s) h += ` ${recTag()} ` + S.t6rec(nf(s.ms, 2), nf(2 * 2048 ** 3 * 4 / 32 / 616e9 * 1e3, 1));
      return h;
    }});
}

/* ---------- 8. bytes of a fused and an unfused chain ---------- */
const UN = ['relu', 'gelu', 'exp', 'tanh', 'sigmoid'], BIN = [['*', 'w'], ['+', 'b'], ['*', 's'], ['+', 'c']];
/* bytes per element of a chain; ops = [{extra: 0|1}], every array float */
const chainBytes = ops => ({u: ops.reduce((s, o) => s + 4 * (1 + o.extra) + 4, 0), f: 4 * (1 + ops.reduce((s, o) => s + o.extra, 0)) + 4});
function c8() {
  if (!$('c8Q')) return;
  let q;
  const gen = () => {
    q = fresh1(() => {
      const k = rnd(2, 5), ops = [], ins = ['x'];
      let prev = 'x';
      for (let i = 1; i <= k; i++) {
        const out = i === k ? 'y' : 't' + i;
        if (Math.random() < .5) { const f = pick(UN); ops.push({extra: 0, code: `${out} = ${f}(${prev})`}); }
        else { const [op, a] = pick(BIN), arr = a + i; ins.push(arr); ops.push({extra: 1, code: `${out} = ${prev} ${op} ${arr}`}); }
        prev = out;
      }
      return Object.assign({ops, ins, html: ops.map((o, i) => `${i + 1}. <code>${esc(o.code)}</code>`).join('<br>')}, chainBytes(ops));
    }, function c8k(x) { return x.html; });
    $('c8Q').innerHTML = S.c8q(q.html);
  };
  numeric({name: 'chain', check: 'c8C', next: 'c8N', fb: 'c8F', inputs: ['c8A', 'c8B'], labels: S.c8h, gen,
    want: () => [q.u, q.f],
    worked: () => {
      const parts = q.ops.map(o => 4 * (1 + o.extra) + 4).join(' + ');
      let h = `${modTag()} ` + S.c8ok(q.u, q.f, parts, q.ins.join(', '));
      const r = rec('08-fusion_fusion', 'fusion'), z = r && r[r.length - 1];
      if (z) h +=  ' ' + gpr('p-fuse', 8, S.c8rec(nf(z.unfused_bytes / z.n), nf(z.fused_bytes / z.n)));
      return h;
    }});
}

/* ---------- 9. roofline ---------- */
const PEAK_BW = 616, PEAK_F = 13400; // GB/s and GFLOP/s, datasheet values for the RTX 2080 Ti, about
function roofKernels() {
  const out = [];
  const s = rec('01-workers_saxpy', 'size');
  if (s) { const r = s[s.length - 1]; out.push({id: 'saxpy', name: 'saxpy', what: `y = a·x + y, n = ${nf(r.n)}`, F: 2 * r.n, B: 12 * r.n, ms: r.ms, fl: '2n', by: '12n'}); }
  const rd = rec('05-reduction_reduce', 'steps');
  if (rd) { const r = rd.find(x => x.kernel === 'warp_shuffle'), N = 2 ** 25; if (r) out.push({id: 'reduce', name: 'warp_shuffle', what: `Σ x, n = 2²⁵`, F: N, B: 4 * N, ms: r.ms, fl: 'n', by: '4n'}); }
  const mm = rec('06-matmul_matmul', 'kernels');
  if (mm) { const r = mm.find(x => x.kernel === 'naive'), n = 2048; if (r) out.push({id: 'naive', name: 'matmul naive', what: `C = A·B, n = ${nf(n)}`, F: 2 * n ** 3, B: 12 * n * n, ms: r.ms, fl: '2n³', by: '3 · 4n²', naive: true}); }
  const tn = rec('07-tensor_tensor', 'gemm');
  if (tn) { const r = tn.find(x => x.kernel === 'sgemm_fp32'), n = 4096; if (r) out.push({id: 'sgemm', name: 'sgemm_fp32 (cuBLAS)', what: `C = A·B, n = ${nf(n)}`, F: 2 * n ** 3, B: 12 * n * n, ms: r.ms, fl: '2n³', by: '3 · 4n²'}); }
  out.forEach(k => { k.I = k.F / k.B; k.gf = k.F / (k.ms * 1e6); k.roof = Math.min(PEAK_BW * k.I, PEAK_F); k.mb = PEAK_BW * k.I < PEAK_F; });
  return out;
}
const big = v => v >= 1e9 ? nf(v / 1e9, 2) + '·10⁹' : v >= 1e6 ? nf(v / 1e6, 1) + '·10⁶' : nf(v);
function drawRoof(svg, pts) {
  const W = svg.clientWidth, H = svg.clientHeight; if (!W || !H) return;
  const ml = 58, mr = 12, mt = 12, mb = 38, x0 = Math.log10(.05), x1 = Math.log10(2000), y0 = 1, y1 = Math.log10(30000);
  const X = v => ml + (Math.log10(v) - x0) / (x1 - x0) * (W - ml - mr), Y = v => H - mb - (Math.log10(v) - y0) / (y1 - y0) * (H - mt - mb);
  let g = '';
  for (let e = -1; e <= 3; e++) { const v = 10 ** e; g += `<line x1="${X(v)}" x2="${X(v)}" y1="${mt}" y2="${H - mb}" stroke="var(--ln)"/><text class="ax" x="${X(v)}" y="${H - mb + 16}" text-anchor="middle">${v < 1 ? nf(v, 1) : nf(v)}</text>`; }
  for (let e = 1; e <= 4; e++) { const v = 10 ** e; g += `<line x1="${ml}" x2="${W - mr}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--ln)"/><text class="ax" x="${ml - 6}" y="${Y(v) + 4}" text-anchor="end">${nf(v)}</text>`; }
  g += `<text class="ax" x="${W - mr}" y="${H - 4}" text-anchor="end">${S.axI}</text><text class="ax" x="${ml + 4}" y="${mt + 12}">${S.axP}</text>`;
  const ridge = PEAK_F / PEAK_BW, xs = .05, ys = PEAK_BW * xs;
  g += `<path d="M${X(xs)},${Y(ys)} L${X(ridge)},${Y(PEAK_F)} L${X(2000)},${Y(PEAK_F)}" fill="none" stroke="var(--au)" stroke-width="2.5" stroke-dasharray="7 4"/>`;
  const rfit = X(ridge) + 8 + S.roofL.length * 7.4 <= W - mr; // else it ends at the right edge
  g += `<text class="lb" x="${rfit ? X(ridge) + 8 : W - mr}" y="${Y(PEAK_F) + 18}" text-anchor="${rfit ? 'start' : 'end'}" style="fill:var(--au);font-size:13px">${S.roofL}</text>`;
  pts.forEach(p => {
    g += `<circle cx="${X(p.I)}" cy="${Y(p.gf)}" r="${p.cur ? 7 : 4.5}" fill="${p.cur ? 'var(--cu)' : 'var(--mut)'}" stroke="var(--s2)" stroke-width="2"/>`;
    const right = X(p.I) < W * .6;
    g += `<text class="lb" x="${X(p.I) + (right ? 11 : -11)}" y="${Y(p.gf) + 4}" text-anchor="${right ? 'start' : 'end'}" style="font-size:13px;${p.cur ? 'font-weight:600' : 'fill:var(--mut)'}">${esc(p.name)}</text>`;
  });
  svg.innerHTML = g;
}
function e6() {
  if (!$('e6K')) return;
  const ks = roofKernels(); if (!ks.length) return;
  let cur = 0, bound = null; const done = new Set();
  const F = $('e6F'), sb = showBtn($('e6C').parentElement);
  const QID = {reduce: 'red8', naive: 'mm_naive', sgemm: 'tc_sgemm_fp32'};
  /* a kernel that is also in chapter 9's quiz keeps its share of the roof (and its point) until that quiz row is answered */
  const qGate = k => QID[k.id] && !(store('profiling.quiz') || {})[QID[k.id]];
  const worked = () => { const k = ks[cur]; if (qGate(k)) return S.e6q(nf(k.I, k.I < 1 ? 3 : 1), k.mb) + ` ${modTag()}`; return S.e6fb(nf(k.I, k.I < 1 ? 3 : 1), nf(k.gf, 0), nf(k.roof, 0), nf(k.gf / k.roof * 100, 0), k.mb) + (k.naive ? S.e6naive(nf(k.gf / k.roof * 100, 0)) : '') + ` ${recTag()} ${modTag()}`; };
  const redraw = () => drawRoof($('e6G'), ks.filter((k, i) => done.has(i) && !qGate(k)).map(k => ({...k, cur: ks.indexOf(k) === cur})));
  const segB = () => $('e6B').querySelectorAll('.btn').forEach(b => { b.classList.toggle('on', b.dataset.o === bound); b.setAttribute('aria-pressed', b.dataset.o === bound); });
  const show = () => {
    const k = ks[cur];
    $('e6T').innerHTML = `<table><tbody>
      <tr><th>${S.e6k}</th><td><code>${esc(k.name)}</code>: ${esc(k.what)}</td></tr>
      <tr><th>${S.e6F} ${modTag()}</th><td class="num">${k.fl} = ${big(k.F)}</td></tr>
      <tr><th>${S.e6B} ${modTag()}</th><td class="num">${k.by} = ${big(k.B)}</td></tr>
      <tr><th>${S.e6t} ${recTag()}</th><td class="num">${nf(k.ms, k.ms < 1 ? 4 : 3)} ${S.ms}</td></tr></tbody></table>`;
    $('e6A').value = ''; F.hidden = true; bound = null; segB(); sb.hidden = true; ST.roofline = {shown: !!store('ex.roofline.shown.' + k.id)};
    redraw();
  };
  G.seg($('e6K'), ks.map(k => `<code>${esc(k.name)}</code>`), 0, i => { cur = i; show(); });
  $('e6B').addEventListener('click', e => { const b = e.target.closest('.btn'); if (!b) return; bound = b.dataset.o; segB(); });
  const go = () => {
    const k = ks[cur], v = num($('e6A'));
    if (v === null || !bound) { say(F, S.both); return; }
    const oks = [close(v, k.I, .03), (bound === 'm') === k.mb], ok = oks.every(Boolean), r = grade('roofline', ok);
    if (ok) { fb(F, true, worked() + (r === 'late' ? ' ' + S.late : '')); done.add(cur); redraw(); sb.hidden = true; }
    else { fb(F, false, hints(S.e6h, [v, bound], [k.I, k.mb ? 'm' : 'c'], oks) + (item('roofline').shown ? '' : ' ' + S.tryShow)); sb.hidden = item('roofline').shown; }
  };
  sb.addEventListener('click', () => { reveal('roofline'); store('ex.roofline.shown.' + ks[cur].id, 1); say(F, `<b>${S.shownH}</b> ` + worked()); done.add(cur); redraw(); sb.hidden = true; land(F); });
  $('e6C').addEventListener('click', go); enter([$('e6A')], go);
  new ResizeObserver(() => safe(redraw)).observe($('e6W'));
  show();
}

/* ---------- 10. pipeline ---------- */
function e7() {
  if (!$('e7Q')) return;
  let q;
  const gen = () => {
    q = fresh1(() => { const c = pick([4, 6, 8]), h = rnd(1, 4), k = rnd(1, 4), d = rnd(1, 4); return {c, h, k, d, s: c * (h + k + d), p: h + k + d + (c - 1) * Math.max(h, k, d)}; },
      function e7k(x) { return [x.c, x.h, x.k, x.d].join(); });
    $('e7Q').innerHTML = S.e7q(q.c, q.h, q.k, q.d);
  };
  const timeline = () => {
    // greedy schedule: each engine runs its chunks in order, a stage starts when the previous stage of the chunk is done
    const st = [q.h, q.k, q.d], free = [0, 0, 0], box = [[], [], []];
    for (let i = 0; i < q.c; i++) { let t = 0; for (let e = 0; e < 3; e++) { const s = Math.max(t, free[e]); box[e].push([s, st[e]]); t = free[e] = s + st[e]; } }
    const T = Math.max(...free), col = ['var(--au)', 'var(--cu)', 'var(--te)'];
    return box.map((r, e) => `<div class="tl"><span>${S.rows[e]}</span><div>${r.map(([s, w], i) => `<i style="left:${s / T * 100}%;width:${w / T * 100}%;background:${col[e]}">${i}</i>`).join('')}</div></div>`).join('');
  };
  numeric({name: 'pipe', check: 'e7C', next: 'e7N', fb: 'e7F', inputs: ['e7A', 'e7B'], labels: S.e7h, gen,
    want: () => [q.s, q.p],
    worked: () => {
      let h = `${modTag()} ` + S.e7fb(q.s, q.p);
      const r = rec('10-async_streams', 'timeline');
      if (r) { const end = n => Math.max(...r.filter(x => x.streams === n).map(x => x.end_ms)), e1 = end(1), e4 = end(4); if (e1 && e4) h +=  ' ' + gpr('p-async', 10, S.e7rec(nf(e1, 2), nf(e4, 2), nf(e1 / e4, 2))); }
      return h;
    },
    figure: on => { $('e7T').innerHTML = on ? timeline() : ''; }});
}

/* ---------- 11. online softmax ---------- */
function e8() {
  if (!$('e8Q')) return;
  let q;
  const gen = () => {
    q = fresh1(() => {
      const n = rnd(3, 4), xs = Array.from({length: n}, () => rnd(0, 6));
      if (xs[0] === Math.max(...xs)) xs.reverse();
      let m = -Infinity, l = 0; const steps = [];
      xs.forEach(x => { const m2 = Math.max(m, x); l = l * Math.exp(m - m2) + Math.exp(x - m2); m = m2; steps.push([x, m, l]); });
      return {xs, l, steps};
    }, function e8k(x) { return x.xs.join(); });
    $('e8Q').innerHTML = S.e8q(q.xs.join(', '));
  };
  numeric({name: 'softmax', check: 'e8C', next: 'e8N', fb: 'e8F', inputs: ['e8A'], labels: S.e8h, gen,
    want: () => [q.l], same: (i, v, w) => close(v, w, .005, .002),
    worked: () => `l = ${nf(q.l, 4)}. ${S.e8fb}<table class="sm"><thead><tr><th class="n">x</th><th class="n">m</th><th class="n">l</th></tr></thead><tbody>${q.steps.map(s => `<tr><td class="n">${s[0]}</td><td class="n">${s[1]}</td><td class="n">${nf(s[2], 4)}</td></tr>`).join('')}</tbody></table>`});
}

/* ---------- 12. PTX or SASS ---------- */
const PTX = ['ld.param.u32 %r2, [_Z9axpy_reluifPKfPf_param_0];', 'mad.lo.s32 %r1, %r3, %r4, %r5;', 'setp.ge.s32 %p1, %r1, %r2;', '@%p1 bra $L__BB0_2;', 'ld.global.nc.f32 %f2, [%rd6];', 'fma.rn.f32 %f4, %f2, %f1, %f3;', 'max.f32 %f6, %f4, %f5;', 'st.global.f32 [%rd7], %f6;', 'cvta.to.global.u64 %rd3, %rd2;'];
const SASS = ['S2R R4, SR_CTAID.X ;', 'IMAD R4, R4, c[0x0][0x0], R3 ;', 'ISETP.GE.AND P0, PT, R4, c[0x0][0x160], PT ;', '@P0 EXIT ;', 'LDG.E.CONSTANT.SYS R2, [R2] ;', 'FFMA R7, R2, c[0x0][0x164], R7 ;', 'FMNMX R7, RZ, R7, !PT ;', 'STG.E.SYS [R4], R7 ;', 'IMAD.WIDE R4, R4, R5, c[0x0][0x170] ;'];
function e9() {
  if (!$('e9L')) return;
  let q, ans;
  const F = $('e9F'), sb = showBtn($('e9C').parentElement);
  /* the SASS lines include "@P0 EXIT", the answer to chapter 12's Predict (p-exit, stored by common.js across pages):
     until it is answered the panel stays folded behind a note, as a data-gate would fold it on its own page */
  const panel = $('e9L').closest('.panel');
  if (panel && !G.answered('p-exit')) {
    panel.hidden = true;
    const n = document.createElement('p'); n.className = 'gated';
    n.innerHTML = `<span>${S.e9gate}</span> <button class="btn sm" type="button">${esc(S.e9open)}</button>`;
    n.querySelector('button').onclick = () => { panel.hidden = false; n.remove(); G.reveal(panel); };
    panel.before(n);
  }
  const marks = on => document.querySelectorAll('#e9L .ps').forEach((row, i) => {
    const ok = ans[i] === q[i][1];
    row.classList.toggle('bad', on && !ok); row.classList.toggle('good', on && ok);
    row.querySelector('.mk').textContent = on ? (q[i][1] === 'p' ? 'PTX' : 'SASS') : '';
  });
  let seed;
  const gen = fresh => { seed = seeded('ptx', fresh, draw); if (store('ex.ptx.shownSeed') === seed) item('ptx').shown = true; };
  const draw = () => {
    q = shuffle([...shuffle(PTX).slice(0, 3).map(s => [s, 'p']), ...shuffle(SASS).slice(0, 3).map(s => [s, 's'])]);
    ans = q.map(() => null); freshItem('ptx');
    $('e9L').innerHTML = q.map(([s], i) => `<div class="ps" data-i="${i}"><code>${esc(s)}</code><span class="seg"><button class="btn" data-o="p" aria-pressed="false">PTX</button><button class="btn" data-o="s" aria-pressed="false">SASS</button></span><span class="mk"></span></div>`).join('');
    F.hidden = true; sb.hidden = true;
    if (isSolved('ptx')) say(F, S.before);
  };
  $('e9L').addEventListener('click', e => {
    const b = e.target.closest('.btn'); if (!b) return;
    const row = b.closest('.ps'); ans[+row.dataset.i] = b.dataset.o;
    row.querySelectorAll('.btn').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
  });
  const go = () => {
    if (ans.includes(null)) { say(F, S.all); return; }
    const k = ans.filter((a, i) => a === q[i][1]).length, ok = k === 6, r = grade('ptx', ok);
    if (ok) { fb(F, true, S.e9fb + (r === 'late' ? ' ' + S.late : '')); marks(true); sb.hidden = true; }
    else { fb(F, false, S.e9h(k) + (item('ptx').shown ? '' : ' ' + S.tryShow)); marks(item('ptx').shown); sb.hidden = item('ptx').shown; }
  };
  sb.addEventListener('click', () => { reveal('ptx'); store('ex.ptx.shownSeed', seed); say(F, `<b>${S.shownH}</b> ` + S.e9fb); marks(true); sb.hidden = true; land(F); });
  $('e9C').addEventListener('click', go); $('e9N').addEventListener('click', () => { gen(true); G.say(S.newVar + ' ' + q.map(x => x[0]).join('; ')); });
  gen(false);
}

/* ---------- 14. the passes of a scan, the iterations of SpMV warps, a stencil on the roofline ---------- */
function x14() {
  if ($('sbQ')) {
    let q;
    const TS = [{n: 'int', b: 4}, {n: 'float', b: 4}, {n: 'double', b: 8}];
    const gen = () => {
      q = fresh1(() => { const k = rnd(16, 28), ty = pick(TS), n = 2 ** k; return {k, ty, n, mb: k * 2 * n * ty.b / 1e6}; }, function sbk(x) { return x.k + x.ty.n; });
      $('sbQ').innerHTML = S.sbq(q.k, q.ty.n, q.ty.b);
    };
    numeric({name: 'scan-bytes', check: 'sbC', next: 'sbN', fb: 'sbF', inputs: ['sbA', 'sbB'], labels: S.sbh, gen,
      want: () => [q.k, q.mb], same: (i, v, w) => i === 0 ? v === w : close(v, w, .02),
      worked: () => {
        let h = `${modTag()} ` + S.sbok(q.k, q.n, q.ty.b, nf(q.mb, q.mb < 100 ? 2 : 0), nf(2 * q.n * q.ty.b / 1e6, 2 * q.n * q.ty.b / 1e6 < 100 ? 2 : 0));
        const r = rec('14-patterns_scan', 'scan');
        if (r) {
          const N = Math.max(...r.map(x => x.n)), f = v => r.find(x => x.type === 'int32' && x.variant === v && x.n === N), k = Math.round(Math.log2(N));
          if (f('hillis_steele') && f('cub')) h += ' ' + gpr('p-scan', 14, S.sbrec(k, nf(f('hillis_steele').gbps, 1), nf(f('hillis_steele').gbps * k, 0), nf(f('cub').gbps, 0)));
        }
        return h;
      }});
  }
  if ($('svQ')) {
    let q;
    const gen = () => {
      q = fresh1(() => {
        const lens = Array.from({length: 32}, () => Math.min(4096, Math.floor(1.5 / Math.pow(1 - Math.random() * .9999, 1 / 1.2))));
        const mx = Math.max(...lens), sum = lens.reduce((a, l) => a + l, 0), vec = lens.reduce((a, l) => a + Math.ceil(l / 32), 0);
        return {lens, mx, sum, vec};
      }, function svk(x) { return x.lens.join(); });
      $('svQ').innerHTML = S.svq(q.lens.join(', '));
    };
    numeric({name: 'spmv-warp', check: 'svC', next: 'svN', fb: 'svF', inputs: ['svA', 'svB'], labels: S.svh, gen,
      want: () => [q.mx, q.vec],
      worked: () => {
        let h = `${modTag()} ` + S.svok(q.mx, q.sum, nf(q.sum / (32 * q.mx) * 100), q.vec);
        const r = rec('14-patterns_spmv', 'spmv'), f = v => r && r.find(x => x.matrix === 'powerlaw' && x.variant === v);
        if (f('scalar_thread_per_row') && f('vector_warp_per_row')) h += ' ' + gpr('p-spmv', 14, S.svrec(nf(f('scalar_thread_per_row').ms, 2), nf(f('vector_warp_per_row').ms, 2)));
        return h;
      }});
  }
  if ($('stQ')) {
    let q;
    const rf = rec('14-patterns_stencil', 'roofline'), cp = rf && (rf.find(x => x.quantity === 'copy_gbps') || {}).value;
    const gen = () => {
      q = fresh1(() => {
        const N = pick([2048, 4096, 8192, 16384]), ty = pick([{n: 'float', b: 4}, {n: 'double', b: 8}]), st = pick([{p: 5, f: 4}, {p: 9, f: 9}]);
        return {N, ty, st, I: st.f / (2 * ty.b), ms: cp ? 2 * ty.b * N * N / (cp * 1e6) : null};
      }, function stk(x) { return [x.N, x.ty.n, x.st.p].join(); });
      $('stQ').innerHTML = S.stq(q.N, q.ty.n, q.st.p, q.st.f) + ' ' + (cp ? S.stcp(nf(cp, 1)) : S.stnone);
    };
    numeric({name: 'stencil-roof', check: 'stC', next: 'stN', fb: 'stF', inputs: ['stA', 'stB'], labels: S.sth, gen,
      want: () => [q.I, q.ms === null ? NaN : q.ms], same: (i, v, w) => close(v, w, .02),
      worked: () => {
        let h = `${modTag()} ${recTag()} ` + S.stok(q.st.f, q.ty.b, nf(q.I, 4).replace(/[.,]?0+$/, ''), nf(cp || 0, 1), q.ms === null ? '—' : nf(q.ms, q.ms < 1 ? 3 : 2));
        const sw = rec('14-patterns_stencil', 'sweep'), nv = sw && sw.find(x => x.variant === 'naive_global');
        if (nv && cp) h += ` ${recTag()} ` + S.strec(nf(nv.ms, 3), nf(8 * 4096 * 4096 / (cp * 1e6), 3));
        return h;
      }});
  }
}

/* ---------- 15. algbw and busbw, a staged copy ---------- */
function x15() {
  if ($('bbQ')) {
    let q;
    const gen = () => {
      q = fresh1(() => {
        const n = pick([2, 4, 8, 16]), S_ = pick([64, 256, 1024]), alg = .8 + Math.random() * 12, t = +(S_ * 1048576 / (alg * 1e6)).toFixed(1);
        const a = S_ * 1048576 / t / 1e6; return {n, S: S_, t, a, b: a * 2 * (n - 1) / n};
      }, function bbk(x) { return [x.n, x.S, x.t].join(); });
      $('bbQ').innerHTML = S.bbq(q.n, q.S, nf(q.t, 1));
    };
    numeric({name: 'busbw', check: 'bbC', next: 'bbN', fb: 'bbF', inputs: ['bbA', 'bbB'], labels: S.bbh, gen,
      want: () => [q.a, q.b], same: (i, v, w) => close(v, w, .02),
      worked: () => {
        let h = `${modTag()} ` + S.bbok(q.S, nf(q.t, 1), nf(q.a, 2), q.n, nf(q.b, 2));
        const r = rec('15-multigpu_allreduce_8', 'allreduce'), x = r && r.filter(z => z.method === 'nccl').sort((u, v) => v.bytes - u.bytes)[0];
        if (x) h += ` ${recTag()} ` + S.bbrec(nf(x.algbw_gbps, 2), nf(x.busbw_gbps, 2), nf(x.ms, 1));
        return h;
      }});
  }
  if ($('sgQ')) {
    let q;
    const gen = () => {
      q = fresh1(() => { const S_ = pick([16, 64, 256, 1024]), a = rnd(6, 13), b = rnd(6, 13), ms = S_ * 1048576 / 1e6 * (1 / a + 1 / b); return {S: S_, a, b, ms, r: S_ * 1048576 / ms / 1e6}; },
        function sgk(x) { return [x.S, x.a, x.b].join(); });
      $('sgQ').innerHTML = S.sgq(q.S, q.a, q.b);
    };
    numeric({name: 'staged', check: 'sgC', next: 'sgN', fb: 'sgF', inputs: ['sgA', 'sgB'], labels: S.sgh, gen,
      want: () => [q.ms, q.r], same: (i, v, w) => close(v, w, .02),
      worked: () => {
        let h = `${modTag()} ` + S.sgok(q.S, q.a, q.b, nf(q.ms, q.ms < 10 ? 2 : 1), nf(q.r, 2));
        const c = rec('10-async_streams', 'copy'), pp = rec('15-multigpu_p2p', 'peer_copy');
        const h2d = c && c.find(x => x.memory === 'pinned' && x.direction === 'h2d'), d2h = c && c.find(x => x.memory === 'pinned' && x.direction === 'd2h');
        const big = pp && pp.filter(x => x.peer_access === 'off' && x.bytes === Math.max(...pp.filter(z => typeof z.bytes === 'number').map(z => z.bytes)));
        if (h2d && d2h && big && big.length) h += ` ${recTag()} ` + S.sgrec(nf(h2d.gbps, 2), nf(d2h.gbps, 2), nf(1 / (1 / h2d.gbps + 1 / d2h.gbps), 2), nf(big.reduce((s_, x) => s_ + x.gbps, 0) / big.length, 2));
        return h;
      }});
  }
}

/* ---------- predictions scoreboard ---------- */
/* a question cut to n characters at a word boundary, with an ellipsis */
const cut = (t, n) => t.length <= n ? t : t.slice(0, n).replace(/\s+\S*$/, '') + '…';
async function preds() {
  const el = $('pS'); if (!el) return;
  const keys = predKeys(), val = k => G.pget(k);
  if (!keys.length) { el.innerHTML = `<p class="m">${S.predNone}</p>`; return; }
  el.innerHTML = `<p class="m">${S.predLoad}</p>`;
  const chs = window.CHAPTERS || [];
  const pages = await Promise.all(chs.map(async c => {
    try {
      const r = await fetch(c.slug + '.html'); if (!r.ok) return null;
      const d = new DOMParser().parseFromString(await r.text(), 'text/html');
      return [...d.querySelectorAll('.predict[id]')].map(p => ({id: p.id, right: p.dataset.right, q: (p.querySelector('p') || {}).textContent || p.id}));
    } catch (e) { return null; }
  }));
  if (pages.every(p => p === null)) {
    el.innerHTML = `<p class="m">${S.predOff}</p><ul>${keys.map(k => `<li><code>${esc(k)}</code>: ${esc((val(k) || '').toUpperCase())}</li>`).join('')}</ul>`;
    return;
  }
  let made = 0, right = 0, rows = '';
  const seen = new Set();
  chs.forEach((c, i) => {
    const ps = pages[i]; if (!ps || !ps.length) return;
    const mine = ps.filter(p => keys.includes(p.id));
    const rt = mine.filter(p => val(p.id) === p.right).length;
    made += mine.length; right += rt; mine.forEach(p => seen.add(p.id));
    const list = ps.map(p => { const v = val(p.id), cls = v === null ? '' : v === p.right ? 'ok' : 'no'; return `<li class="${cls}"><a href="${c.slug}.html#${encodeURIComponent(p.id)}">${esc(cut(p.q.trim(), 110))}</a>${v ? ` <b>${esc(S.yours(v.toUpperCase(), v === p.right, p.right.toUpperCase()))}</b>` : ''}</li>`; }).join('');
    rows += `<tr><td data-l="${S.chap}"><a href="${c.slug}.html">${c.n}. ${esc(c[lang][0])}</a><ul class="pl">${list}</ul></td><td class="n" data-l="${S.made}">${mine.length} / ${ps.length}</td><td class="n" data-l="${S.right}">${rt}</td></tr>`;
  });
  const orphan = keys.filter(k => !seen.has(k));
  el.innerHTML = `<p role="status">${S.predSum(made, right)}</p><table class="stack"><thead><tr><th>${S.chap}</th><th class="n">${S.made}</th><th class="n">${S.right}</th></tr></thead><tbody>${rows}</tbody></table>` +
    (orphan.length ? `<p class="m" style="margin-top:12px">${orphan.map(k => `<code>${esc(k)}</code>`).join(' ')}: ${S.predNoPage}</p>` : '');
}

/* ---------- answer key and handout on the instructors page ---------- */
async function keys() {
  if (!$('answers')) return;
  const ordKey = (id, prog, table, key) => {
    const el = $(id), r = rec(prog, table); if (!el || !r) return;
    const items = el.dataset.items.split(',');
    const rows = items.map(it => r.find(x => String(x[key]) === it)).filter(Boolean).sort((a, b) => a.ms - b.ms);
    el.innerHTML = rows.map(x => `<code>${esc(x[key])}</code> <span class="num">${nf(x.ms, x.ms < 1 ? 4 : 3)} ${S.ms}</span>`).join(' &lt; ');
  };
  ordKey('kOrdRed', '05-reduction_reduce', 'steps', 'kernel');
  ordKey('kOrdTen', '07-tensor_tensor', 'gemm', 'kernel');
  const tb = $('kRoof');
  if (tb) tb.innerHTML = roofKernels().map(k => `<tr><td data-l="${S.e6k}"><code>${esc(k.name)}</code></td><td class="n" data-l="${S.axI}">${nf(k.I, k.I < 1 ? 3 : 1)}</td><td data-l="${S.e6b}">${k.mb ? S.mem : S.cmp}</td><td class="n" data-l="${S.axP}">${nf(k.gf, 0)}</td><td class="n" data-l="%">${nf(k.gf / k.roof * 100, 0)}%</td></tr>`).join('');
  const p = rec('10-async_streams', 'timeline');
  if (p && $('kPipe')) { const end = n => Math.max(...p.filter(x => x.streams === n).map(x => x.end_ms)); $('kPipe').textContent = `${nf(end(1), 2)} / ${nf(end(4), 2)} ${S.ms} = ×${nf(end(1) / end(4), 2)}`; }
  const r8 = rec('08-fusion_fusion', 'fusion'), z = r8 && r8[r8.length - 1];
  if (z && $('kChain')) $('kChain').textContent = `${nf(z.unfused_bytes / z.n)} / ${nf(z.fused_bytes / z.n)}`;
  if ($('kNex')) $('kNex').textContent = GROUPS.length;
  if ($('kNit')) $('kNit').textContent = EX.length;
  /* multiple-choice letters: read from the exercises page itself (data-right) */
  const slots = [...document.querySelectorAll('[data-key-mc]')];
  if (slots.length) {
    let doc = null;
    try { const r = await fetch('exercises.html'); if (r.ok) doc = new DOMParser().parseFromString(await r.text(), 'text/html'); } catch (e) {}
    slots.forEach(el => {
      const n = el.dataset.keyMc, box = doc && doc.querySelector(`.mc[data-ex="${n}"]`);
      const right = box && box.dataset.right;
      const btn = box && right && box.querySelector(`.opts .btn[data-o="${right}"]`);
      if (!btn) { el.textContent = right && !doc ? right.toUpperCase() : doc ? S.keyMiss : S.keyOff; return; }
      const c = btn.cloneNode(true), b = c.querySelector('b'), letter = b ? b.textContent : right.toUpperCase(); if (b) b.remove(); c.querySelectorAll('.vh').forEach(x => x.remove());
      el.innerHTML = `<b>${esc(letter)}</b>, ${c.innerHTML.trim()}`;
    });
  }
  /* chapters 14 and 15, and the programming assignments, from the run of 2026-12-20 */
  const rf = rec('14-patterns_stencil', 'roofline'), cp = rf && rf.find(x => x.quantity === 'copy_gbps');
  if (cp && $('kCopy')) $('kCopy').textContent = `${nf(cp.value, 1)} ${RU ? 'ГБ/с' : 'GB/s'}`;
  const pc = rec('15-multigpu_p2p', 'peer_copy');
  if (pc && $('kStage')) {
    const m = k => { const r = pc.filter(x => x.link === k && x.peer_access === 'off' && x.bytes >= 64 << 20); return r.reduce((a, x) => a + x.gbps, 0) / r.length; };
    $('kStage').textContent = RU ? `${nf(m('PIX'), 2)} ГБ/с под одним коммутатором, ${nf(m('NODE'), 2)} ГБ/с через два` : `${nf(m('PIX'), 2)} GB/s under one switch, ${nf(m('NODE'), 2)} GB/s across two`;
  }
  safe(assignments);
  const hb = $('printHo');
  if (hb) hb.addEventListener('click', () => { const d = $('hoD'); if (d) d.open = true; document.body.classList.add('print-ho'); window.print(); });
  window.addEventListener('afterprint', () => document.body.classList.remove('print-ho'));
}

/* ---------- the programming assignments on the instructors page: targets, verdicts and values from the record ---------- */
const ASG = ['transpose', 'reduce', 'sgemm', 'scan', 'softmax', 'overlap'];
const CHEATS = ['skip', 'macro', 'library', 'timedsize', 'nonblocking'];
function assignments() {
  const tb = $('asgT'); if (!tb) return;
  const R = window.REC || {};
  const UNIT = RU ? {of_copy: 'от копирования', of_naive: 'от простого', of_cublas: 'от cuBLAS', of_cub: 'от CUB', of_unfused: 'от версии без слияния', of_pipeline: 'от конвейера'}
    : {of_copy: 'of copy', of_naive: 'of naive', of_cublas: 'of cuBLAS', of_cub: 'of CUB', of_unfused: 'of unfused', of_pipeline: 'of pipeline'};
  const CN = RU ? {skip: 'пропуск', macro: 'макросы', library: 'библиотека', timedsize: 'размер замера', nonblocking: 'неблокирующий поток'} : {skip: 'skip', macro: 'macro', library: 'library', timedsize: 'timed size', nonblocking: 'non-blocking'};
  /* the table that has a "target" row, and the columns where the target is a number */
  const targets = r => { for (const t of Object.values(r.tables)) { const tg = t.find(x => x.variant === 'target'); if (tg) return {t, cols: Object.keys(tg).filter(k => k !== 'variant' && typeof tg[k] === 'number'), tg}; } return null; };
  const status = r => !r ? '—' : r.meta.build_exit === 3 ? 'REJECTED' : r.meta.build_exit === 4 ? (RU ? 'не компилируется' : 'does not compile') : (r.meta.verdict || '?');
  const val = (r, tt) => { const y = r && tt && r.tables && Object.values(r.tables).flat().find(x => x.variant === 'yours'); return y ? tt.cols.map(c => nf(y[c], 2)).join(' · ') : '—'; };
  let margin = Infinity, spread = 0;
  const rows = ASG.map(a => {
    const st = R[`assignments_${a}_starter`], re = R[`assignments_${a}_reference`], co = R[`assignments_${a}_control-nonblocking`]; if (!st || !re) return '';
    const tt = targets(re); if (!tt) return '';
    const lower = tt.cols.includes('of_pipeline');
    const tgt = tt.cols.map(c => `${lower ? '≤' : '≥'} ${nf(tt.tg[c], 2)} ${UNIT[c] || esc(c)}`).join('<br>');
    const yo = tt.t.find(x => x.variant === 'yours');
    tt.cols.forEach(c => { margin = Math.min(margin, lower ? tt.tg[c] / yo[c] : yo[c] / tt.tg[c]); });
    [re, co].forEach(r => r && Object.values(r.tables).flat().forEach(x => { if (typeof x.spread_pct === 'number') spread = Math.max(spread, x.spread_pct); }));
    const cheats = CHEATS.map(c => [c, status(R[`assignments_${a}_cheat-${c}`])]), caught = cheats.filter(c => c[1] !== 'PASS' && c[1] !== '—').length;
    const sv = `${esc(status(st))}, exit ${st.meta.exit}${st.meta.fail && st.meta.fail.length ? ': ' + esc(st.meta.fail[0]) : ''}`;
    return `<tr><td data-l="${RU ? 'Задание' : 'Assignment'}"><code>${a}</code></td><td data-l="${RU ? 'Цель' : 'Target'}">${tgt}</td><td data-l="${RU ? 'Заготовка' : 'Starter'}">${sv}</td>`
      + `<td data-l="${RU ? 'Эталон' : 'Reference'}">${val(re, tt)}, ${esc(status(re))}</td>`
      + `<td data-l="${RU ? 'Пять обманов' : 'Five cheats'}">${caught} ${RU ? 'из' : 'of'} ${CHEATS.length} ${RU ? 'пойманы' : 'caught'}<br><span class="m">${cheats.map(c => `${CN[c[0]]} ${esc(c[1])}`).join(' · ')}</span></td>`
      + `<td data-l="${RU ? 'Контроль' : 'Control'}">${co ? `${val(co, tt)}, ${esc(status(co))}` : '—'}</td></tr>`;
  });
  tb.innerHTML = rows.join('');
  if ($('asgL')) $('asgL').innerHTML = G.recLabel('assignments_sgemm_reference', RU ? 'сборка и проверка заготовок, эталонов, обманов и верного решения в неблокирующем потоке' : 'build and harness on the starters, the references, the cheats and a correct solution on a non-blocking stream');
  if ($('asgC')) $('asgC').innerHTML = RU
    ? `Каждая строка собрана и запущена в своём процессе. Пять обманов: пропустить работу после вызовов, которые проверяет проверка правильности; макросы, которые переписывали проверки старой версии; вызов библиотеки; особый случай на измеряемом размере; медленная, но верная работа в неблокирующем потоке команд, который функция не дожидается. Последний столбец — верное решение в неблокирующем потоке, которое ждёт его перед возвратом. ${isFinite(margin) ? `Эталоны превышают цели не меньше чем на ${nf((margin - 1) * 100, 0)}%, а разброс каждого измерения в прогонах эталонов и верных решений не больше ${nf(spread, 1)}%.` : ''}`
    : `Each row was built and run in a process of its own. The five cheats: skip the work after the calls the correctness checks make; macros that rewrote the checks of the old harness; a library call; a special case at the timed size; slow but correct work on a non-blocking stream that the function does not wait for. The last column is a correct solution on a non-blocking stream that waits for it before returning. ${isFinite(margin) ? `The references clear their targets by at least ${nf((margin - 1) * 100, 0)}%, and every timed arm of the reference and control runs had a spread of at most ${nf(spread, 1)}%.` : ''}`;
}

/* ---------- start ---------- */
[mcs, g1, e1, e2, e3, o5, ords, t6, f7, c8, e6, e7, e8, e9, x14, x15, progress].forEach(f => safe(f));
safe(() => keys().catch(e => console.error(e))); safe(() => preds().catch(e => console.error(e)));
const xm = $('xMsg');
if (xm && !G.persist) say(xm, G.t('storageBlocked'));
const fg = $('xForget');
if (fg) {
  fg.textContent = S.forget;
  const row = document.createElement('div'); row.className = 'fb'; row.hidden = true; row.setAttribute('role', 'group');
  row.innerHTML = `<p style="margin:0 0 8px">${S.forgetQ}</p><div class="row"><button class="btn pri" type="button">${S.forgetYes}</button><button class="btn" type="button">${S.forgetNo}</button></div>`;
  fg.parentElement.after(row);
  const [yes, no] = row.querySelectorAll('button');
  fg.addEventListener('click', () => { row.hidden = false; no.focus(); });
  no.addEventListener('click', () => { row.hidden = true; fg.focus(); });
  yes.addEventListener('click', () => {
    G.forget(k => k.startsWith('pred.') || k.startsWith('ex.') || k.startsWith('hook.') || k === 'profiling.quiz' || k === 'fusion.sm4');
    Object.keys(ST).forEach(k => delete ST[k]);
    row.hidden = true; progress(); safe(() => preds().catch(e => console.error(e)));
    say(xm, S.forgot + (G.persist ? '' : ' ' + G.t('storageBlocked'))); fg.focus();
  });
}
document.querySelectorAll('[data-btn]').forEach(b => { b.textContent = S[b.dataset.btn]; });
}
