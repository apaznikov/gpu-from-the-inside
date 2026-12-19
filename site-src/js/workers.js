/* Chapter 1, A thousand slow workers: the SM scheduler simulator, a zoomable floorplan of the GPU,
   Little's law, the grid painter, block waves, the recorded saxpy run and the live bandwidth bench. */
{
const {$, esc, nf, safe, RM, seg, rec, recMeta, gpu, timeIt, pass, bars, store, lang, pl} = G;
const RU = lang === 'ru';
const S_ = RU ? {
  cyc: n => `такт ${n}`,
  lv: ['Видеокарта', 'SM', 'Планировщик и варп', 'Поток'],
  host: 'Процессор и оперативная память компьютера (хост)', bus: 'PCIe 3.0 ×16, около 16 ГБ/с',
  dram: 'память видеокарты · 11 ГБ GDDR6 · шина 352 бита', dram2: 'память видеокарты (те же 11 ГБ, с другой стороны кристалла)', l2: 'кэш L2, 5,5 МиБ, общий для всех SM',
  smHint: 'Медные клетки — SM, все 68. Нажмите на любую.',
  part: i => `Подраздел ${i}: планировщик варпов`, regs: 'регистры · 64 КиБ',
  units: ['16 дорожек FP32', '16 дорожек INT32', '2 тензорных ядра', 'загрузка и запись', 'exp, sin, 1/x'],
  l1: 'L1-кэш и разделяемая память · 96 КиБ на SM', partHint: 'Один SM изнутри. Нажмите на любой из четырёх подразделов.',
  warp: i => `варп ${i}`, st: ['выполняется', 'готов', 'ждёт память'],
  ffma: w => `r4 = r1 · r2 + r4 — одна инструкция сразу для 32 потоков варпа ${w}`,
  schedHint: p => `Планировщик ${p}: сначала список его 8 варпов, рядом или ниже — 32 потока выполняемого варпа: сверху новое значение r4, снизу индекс потока на SM. Нажмите на поток.`,
  thr: (tx, b) => `поток ${tx} в блоке ${b}`,
  thrSub: (w, l) => `варп ${w} на этом SM, дорожка ${l}. Здесь блоки по 256 потоков, и на SM живут 4 таких блока`,
  regsL: 'Его регистры; обычно ядру хватает 32–128 из 255',
  acc: [[1, 'свои регистры: мгновенно, другие потоки обратиться к ним не могут'], [1, 'разделяемая память своего блока: быстро, одна на весь блок'], [1, 'память видеокарты: медленно, общая для всех'], [0, 'регистры других потоков: только обменом внутри варпа (глава 2)'], [0, 'разделяемая память чужого блока']],
  inProg: 'Что это в программе',
  aside: [
    {h: 'Видеокарта: 68 SM вокруг общего кэша', t: '<p>Видеокарта — отдельный компьютер на плате, со своей памятью. Процессор компьютера (хост) готовит данные, копирует их по шине PCIe и сообщает видеокарте, какое ядро запустить и на какой сетке. Дальше видеокарта работает сама.</p><p>Почти весь кристалл занимают <b>потоковые мультипроцессоры</b>, SM (streaming multiprocessor). Каждый из них — во многом независимый маленький процессор. У AMD они называются CU (compute unit), у Apple — ядрами GPU. Все SM делят один кэш L2 и одну память видеокарты.</p>',
     k: [['68', 'SM у RTX 2080 Ti'], ['5,5 МиБ', 'кэш L2'], ['11 ГБ', 'GDDR6, 616 ГБ/с']], pg: 'Сетка: все блоки одного запуска. Видеокарта раздаёт их по своим SM.'},
    {h: 'SM: четыре подраздела и разделяемая память', t: '<p>SM архитектуры Turing состоит из четырёх одинаковых подразделов (у NVIDIA — processing blocks). В каждом есть <b>планировщик варпов</b>, четверть регистров, 16 дорожек FP32, каждая из которых за такт делает одно слитое умножение-сложение (FMA), 16 дорожек INT32 и два тензорных ядра для умножения матриц. Рядом блоки загрузки и записи и блок специальных функций.</p><p>NVIDIA называет дорожку FP32 «CUDA-ядром»: 4 × 16 = 64 на SM, 64 × 68 = 4352 на карте. Название вводит в заблуждение: CUDA-ядро — одна дорожка векторного вычислителя, отдельным процессором оно не является.</p><p>Кэш L1 и <b>разделяемая память</b> (shared memory), которую программа заполняет сама, общие для всего SM.</p>',
     k: [['4', 'планировщика'], ['64', 'дорожки FP32'], ['256 КиБ', 'регистров'], ['32', 'варпа максимум']], pg: 'Блок: целиком выполняется на одном SM и не переезжает. Его потоки делят разделяемую память. На одном SM одновременно живут несколько блоков.'},
    {h: 'Варп: 32 потока, одна инструкция', t: '<p>Варпы SM поделены между планировщиками четырёх подразделов, по 8 на каждый, если на SM 32 варпа. Каждый такт планировщик выбирает один <b>готовый</b> варп и выдаёт его инструкцию сразу для 32 потоков. Каждая дорожка выполняет её для своего потока, со своими числами. Это SIMT: одна инструкция, много потоков.</p><p>У Turing в подразделе 16 дорожек FP32, поэтому FP32-инструкция варпа занимает их два такта. В промежутке планировщик выдаёт что-то другое, например целочисленную инструкцию или загрузку. У более новых чипов дорожек 32.</p><p>Остальные варпы ждут: одни данных из памяти, другие своей очереди. Переключение ничего не стоит, потому что регистры всех варпов всегда на месте. Симулятор в начале страницы показывает эту картину во времени.</p>',
     k: [['32', 'потока в варпе'], ['1', 'инструкция за такт на планировщик'], ['8', 'варпов на планировщик максимум']], pg: 'Варп: 32 соседних потока блока, 0–31, 32–63 и так далее. В коде его не видно, но от него зависит скорость.'},
    {h: 'Поток: свои регистры и свой индекс', t: '<p><b>Поток</b> — один исполнитель функции-ядра. У него свои регистры, в которых лежат его переменные, и свой индекс: <code>threadIdx</code> и <code>blockIdx</code>. По индексу поток решает, какие данные обрабатывать.</p><p>Отдельно поток не выполняется. Планировщик выдаёт его инструкции вместе со всем варпом. Обратиться к его регистрам другие потоки не могут, а обмен значениями между дорожками варпа дают шаффлы из главы 2. С потоками своего блока он общается через разделяемую память, со всеми остальными через память видеокарты.</p>',
     k: [['255', 'регистров максимум'], ['4 байта', 'каждый'], ['1024', 'потока в блоке максимум']], pg: 'Поток: одна копия функции-ядра со своими индексами.'}],
  map: [[['Сетка', 'все блоки одного запуска ядра'], ['Видеокарта', 'блоки раздаются по всем SM']], [['Блок', 'до 1024 потоков с разделяемой памятью'], ['SM', 'блок целиком выполняется на одном SM']], [['Варп', '32 соседних потока блока'], ['Подраздел SM', 'свой планировщик, одна инструкция за такт']], [['Поток', 'одна копия функции-ядра'], ['Дорожка и регистры', 'своя дорожка, свои регистры']]],
  mem: [['Регистры', 'до 1 КиБ на поток, 255 × 4 байта', '≈ 1 такт'], ['Разделяемая память и L1', '96 КиБ на SM', '≈ 20–30 тактов'], ['Кэш L2', '5,5 МиБ на всю видеокарту', '≈ 190 тактов'], ['Память видеокарты', '11 ГБ, видна всем потокам', '≈ 300+ тактов']],
  pre: ['RTX 2080 Ti', 'RTX 4090', 'H100 SXM'],
  lk: ['кБ в пути по всей видеокарте (1 кБ = 1000 байт)', 'кБ на один SM', 'загрузок варпа в пути на SM', 'загрузок на каждый варп, не меньше 1'], unMore: ' (больше, чем помещается на SM, 32)',
  lpk: (n, N, w) => `Один SM: ${n} ${pl(N, 'загрузка', 'загрузки', 'загрузок')} по 128 байт в пути одновременно; светлые клетки — сверх ${w} ${pl(w, 'варпа', 'варпов', 'варпов')}, которые помещаются на SM`,
  lt1: (w, n, k) => `Варпов на SM помещается ${w}, а загрузок в пути нужно ${n}, поэтому каждый варп должен держать в пути в среднем ${nf(k, 1)} независимой загрузки` + (k < 2 ? ': некоторым варпам нужно по две.' : '. Одних потоков для этого мало.'),
  lt0: 'Здесь хватает по одной загрузке на варп, если SM заполнен варпами.',
  gk: ['блоков в сетке', n => `${pl(n, 'поток', 'потока', 'потоков')} всего`, (n, p) => `${pl(n, 'лишний поток', 'лишних потока', 'лишних потоков')} (${p}%)`, (n, last) => `${pl(n, 'варп', 'варпа', 'варпов')} в блоке` + (last < 32 ? `, в последнем занято ${last} из 32 дорожек` : ''), (n, p) => `${pl(n, 'дорожка простаивает', 'дорожки простаивают', 'дорожек простаивают')} (${p}%): лишние потоки и пустые места варпов`],
  gm: ['по блокам', 'по варпам'], gAria: (tx, ty, bx, by) => `поток ${tx},${ty} блока ${bx},${by}`,
  gOff: 'x < 20 и y < 12? нет — поток ничего не делает', gOn: k => `считает c[y·20 + x] = c[<b>${k}</b>]`,
  gIn: (tid, w, l) => `индекс в блоке = ${tid}: варп ${w}, дорожка ${l}`,
  wk: [n => pl(n, 'волна', 'волны', 'волн'), 'мест занято за всё время', n => pl(n, 'блок можно добавить бесплатно', 'блока можно добавить бесплатно', 'блоков можно добавить бесплатно')],
  us: 'мкс', ms: 'мс', gbs: 'ГБ/с', blk: 'блок',
  pA: ['n = 1024', 'n = 65 536', 'n = 67 108 864'],
  sizeL: 'Пропускная способность saxpy в зависимости от n', blockL: 'Та же сетка на 67 млн элементов, разный размер блока',
  peak: 'паспортный пик, около 616 ГБ/с', xN: 'элементов n', yG: 'ГБ/с',
  rk: ['мкс — время самых маленьких запусков', 'ГБ/с — лучшая точка', 'от паспортного пика'],
  tipS: p => `n = ${nf(p.x)}: ${nf(p.ms * 1000, 2)} мкс, ${nf(p.y, 1)} ГБ/с`,
  blockCap: (b, x) => `Блок из ${b} ${pl(b, 'потока', 'потоков', 'потоков')} даёт ${x} от лучшей скорости. SM Turing держит не больше 16 блоков, и с такими блоками на нём всего 512 потоков из 1024 возможных. Чем меньше загрузок в пути, тем ниже пропускная способность.`,
  fx: v => v >= 1048576 ? nf(v / 1048576) + ' млн' : v >= 1024 ? nf(v / 1024) + ' тыс' : nf(v),
  exps: ['Опыт 1: число потоков', 'Опыт 2: размер задачи'], szs: n => `${n} млн чисел`,
  run: 'Запустить замер', measuring: (i, n) => `<b>Идёт замер:</b> точка ${i} из ${n}…`,
  done: n => `<b>Готово.</b> Замер на: ${n}. ${G.persist ? 'Результат сохранён в этом браузере.' : 'Результат хранится, пока вы не уйдёте с этой страницы.'}`, broke: '<b>Замер прервался</b> из-за ошибки в странице; сообщение браузера: ',
  bL0: 'ГБ/с в зависимости от числа потоков', bL1: 'ГБ/с в зависимости от размера массива',
  modelL: 'модель видеокарты, не замер', liveL: n => `ваша видеокарта: ${n}`,
  xT: 'потоков в сетке', xS: 'чисел в массиве',
  bk: ['ГБ/с, лучшая точка', 'потоков дают 80% скорости', 'мкс на самый маленький запуск'],
  bt0: (n, N, g, lat) => `Первая точка: ${n} ${N >= 1024 ? 'потоков' : pl(N, 'поток', 'потока', 'потоков')}, у каждого в пути две загрузки по 4 байта. По закону Литтла задержка ≈ ${n} · 8 байт / ${g} ГБ/с ≈ ${lat} нс. Это грубая оценка задержки памяти вашей видеокарты.`,
  bt1: (n, kb, us) => `Массив из ${n} чисел — это ${kb} КиБ трафика, а ядро всё равно идёт ${us} мкс, и почти всё это время уходит на запуск. Поэтому компиляторы сливают мелкие операции в одно ядро.`,
  btM: 'Пунктир показывает модель видеокарты на 500 ГБ/с с задержкой 600 нс и 8 мкс на запуск, чтобы была видна форма кривой. Запустите замер, чтобы увидеть свою.',
} : {
  cyc: n => `cycle ${n}`,
  lv: ['GPU', 'SM', 'Scheduler and warp', 'Thread'],
  host: 'Host CPU and system memory', bus: 'PCIe 3.0 ×16, about 16 GB/s',
  dram: 'device memory · 11 GB GDDR6 · 352-bit bus', dram2: 'device memory (the same 11 GB, other side of the die)', l2: 'L2 cache, 5.5 MiB, shared by all SMs',
  smHint: 'Each copper square is one SM, all 68 of them. Tap or click one.',
  part: i => `Sub-partition ${i}: warp scheduler`, regs: 'registers · 64 KiB',
  units: ['16 FP32 lanes', '16 INT32 lanes', '2 tensor cores', 'load and store', 'exp, sin, 1/x'],
  l1: 'L1 cache and shared memory · 96 KiB per SM', partHint: 'One SM from the inside. Tap or click any of the four sub-partitions.',
  warp: i => `warp ${i}`, st: ['issuing', 'ready', 'waits for memory'],
  ffma: w => `r4 = r1 · r2 + r4, one instruction for all 32 threads of warp ${w}`,
  schedHint: p => `Scheduler ${p}: first the list of its 8 warps, then, beside or below it, the 32 threads of the issuing warp, with the new value of r4 on top and the thread's index on the SM under it. Tap or click a thread.`,
  thr: (tx, b) => `thread ${tx} of block ${b}`,
  thrSub: (w, l) => `warp ${w} on this SM, lane ${l}. Blocks here are 256 threads, and 4 of them live on the SM`,
  regsL: 'Its registers; a kernel usually needs 32 to 128 of the 255',
  acc: [[1, 'its own registers: immediate, no other thread can address them'], [1, 'shared memory of its block: fast, shared with 255 neighbours'], [1, 'device memory: slow, shared by everyone'], [0, 'registers of other threads: only through shuffles inside the warp (chapter 2)'], [0, 'shared memory of another block']],
  inProg: 'What it is in the program',
  aside: [
    {h: 'The GPU: 68 SMs around a shared cache', t: '<p>A GPU is a separate computer on a card, with its own memory. The host CPU prepares data, copies it over PCIe and tells the GPU which kernel to run on which grid. From there the GPU works on its own.</p><p>Most of the die is <b>streaming multiprocessors</b>, SMs: nearly independent small processors. AMD calls them compute units (CUs), Apple calls them GPU cores. All SMs share one L2 cache and one device memory.</p>',
     k: [['68', 'SMs on an RTX 2080 Ti'], ['5.5 MiB', 'L2 cache'], ['11 GB', 'GDDR6, 616 GB/s']], pg: 'Grid: all blocks of one launch. The GPU hands them out to its SMs.'},
    {h: 'The SM: four sub-partitions and shared memory', t: '<p>A Turing SM has four identical sub-partitions (NVIDIA\'s "processing blocks"). Each has a <b>warp scheduler</b>, a quarter of the registers, 16 FP32 lanes that each do one fused multiply-add per cycle, 16 INT32 lanes and two tensor cores for matrix multiply. Load/store and special-function units sit beside them.</p><p>NVIDIA calls an FP32 lane a "CUDA core": 4 × 16 = 64 per SM, 64 × 68 = 4352 on the card. The name is misleading, because a CUDA core is one lane of a vector unit and not a processor.</p><p>The L1 cache and <b>shared memory</b>, which the program fills itself, serve the whole SM.</p>',
     k: [['4', 'schedulers'], ['64', 'FP32 lanes'], ['256 KiB', 'registers'], ['32', 'warps at most']], pg: 'Block: runs entirely on one SM and stays there. Its threads share shared memory. Several blocks live on one SM at once.'},
    {h: 'The warp: 32 threads, one instruction', t: '<p>The warps of an SM are divided among the schedulers of its four sub-partitions, 8 to each when the SM holds 32 warps. Every cycle a scheduler picks one <b>ready</b> warp and issues its instruction for all 32 threads. Each lane runs it for its own thread, on its own numbers. This is SIMT: single instruction, multiple threads.</p><p>On Turing a sub-partition has 16 FP32 lanes, so a warp\'s FP32 instruction occupies them for two cycles. In between, the scheduler issues something else, such as an integer instruction or a load. Newer chips have 32.</p><p>The other warps wait, some for memory, some for their turn. Switching costs nothing, because every warp\'s registers stay in place. The simulator at the top of the page shows this picture over time.</p>',
     k: [['32', 'threads per warp'], ['1', 'instruction per cycle per scheduler'], ['8', 'warps per scheduler at most']], pg: 'Warp: 32 consecutive threads of a block, 0–31, 32–63 and so on. The code does not name it, but speed depends on it.'},
    {h: 'The thread: its own registers and its own index', t: '<p>A <b>thread</b> is one executor of the kernel function. It has its own registers, which hold its variables, and its own index: <code>threadIdx</code> and <code>blockIdx</code>. From the index it decides which data to work on.</p><p>A thread never runs alone. The scheduler issues its instructions together with the rest of its warp. No other thread can address its registers, and chapter 2\'s shuffles exchange values between lanes of a warp. It talks to its block through shared memory and to all other threads through device memory.</p>',
     k: [['255', 'registers at most'], ['4 bytes', 'each'], ['1024', 'threads per block at most']], pg: 'Thread: one copy of the kernel function with its own indices.'}],
  map: [[['Grid', 'all blocks of one kernel launch'], ['GPU', 'blocks are handed out to all SMs']], [['Block', 'up to 1024 threads with shared memory'], ['SM', 'a block runs entirely on one SM']], [['Warp', '32 consecutive threads of a block'], ['SM sub-partition', 'its own scheduler, one instruction per cycle']], [['Thread', 'one copy of the kernel function'], ['Lane and registers', 'its own lane, its own registers']]],
  mem: [['Registers', 'up to 1 KiB per thread, 255 × 4 bytes', '≈ 1 cycle'], ['Shared memory and L1', '96 KiB per SM', '≈ 20–30 cycles'], ['L2 cache', '5.5 MiB for the whole GPU', '≈ 190 cycles'], ['Device memory', '11 GB, seen by every thread', '≈ 300+ cycles']],
  pre: ['RTX 2080 Ti', 'RTX 4090', 'H100 SXM'],
  lk: ['kB in flight across the GPU (1 kB = 1000 bytes)', 'kB per SM', 'warp loads in flight per SM', 'loads per warp, at least 1'], unMore: ' (more than an SM holds, 32)',
  lpk: (n, N, w) => `One SM: ${n} ${pl(N, 'load', 'loads')} of 128 bytes in flight at once; light squares are beyond the ${w} ${pl(w, 'warp', 'warps')} an SM holds`,
  lt1: (w, n, k) => `An SM holds ${w} warps but needs ${n} loads in flight, so each warp must keep ${nf(k, 1)} independent loads going on average` + (k < 2 ? ': some warps need two.' : ', which threads alone do not supply.'),
  lt0: 'One load per warp is enough here, if the SM is full of warps.',
  gk: ['blocks in the grid', n => `${pl(n, 'thread', 'threads')} in total`, (n, p) => `${pl(n, 'surplus thread', 'surplus threads')} (${p}%)`, (n, last) => `${pl(n, 'warp', 'warps')} per block` + (last < 32 ? `, the last uses ${last} of 32 lanes` : ''), (n, p) => `idle ${pl(n, 'lane', 'lanes')} (${p}%): surplus threads and empty warp slots`],
  gm: ['by block', 'by warp'], gAria: (tx, ty, bx, by) => `thread ${tx},${ty} of block ${bx},${by}`,
  gOff: 'x < 20 and y < 12? no: the thread does nothing', gOn: k => `computes c[y·20 + x] = c[<b>${k}</b>]`,
  gIn: (tid, w, l) => `index in block = ${tid}: warp ${w}, lane ${l}`,
  wk: [n => pl(n, 'wave', 'waves'), 'of slots used over the run', n => pl(n, 'block could be added for free', 'blocks could be added for free')],
  us: 'µs', ms: 'ms', gbs: 'GB/s', blk: 'block',
  pA: ['n = 1024', 'n = 65,536', 'n = 67,108,864'],
  sizeL: 'saxpy bandwidth against n', blockL: 'The same 67-million-element grid, different block sizes',
  peak: 'vendor peak, about 616 GB/s', xN: 'elements n', yG: 'GB/s',
  rk: ['µs, time of the smallest launches', 'GB/s, the best point', 'of the vendor peak'],
  tipS: p => `n = ${nf(p.x)}: ${nf(p.ms * 1000, 2)} µs, ${nf(p.y, 1)} GB/s`,
  blockCap: (b, x) => `A block of ${b} threads reaches ${x} of the best bandwidth. A Turing SM holds at most 16 blocks, so only 512 of its 1024 thread slots are filled, and with fewer loads in flight the bandwidth drops.`,
  fx: v => v >= 1048576 ? nf(v / 1048576) + 'M' : v >= 1024 ? nf(v / 1024) + 'K' : nf(v),
  exps: ['Experiment 1: number of threads', 'Experiment 2: problem size'], szs: n => `${n}M numbers`,
  run: 'Run the measurement', measuring: (i, n) => `<b>Measuring:</b> point ${i} of ${n}…`,
  done: n => `<b>Done.</b> Measured on: ${n}. ${G.persist ? 'The result is saved in this browser.' : 'The result is kept until you leave this page.'}`, broke: '<b>The measurement stopped</b> because of an error in the page; the browser\'s message: ',
  bL0: 'GB/s against the number of threads', bL1: 'GB/s against the array size',
  modelL: 'model of a GPU, not a measurement', liveL: n => `your GPU: ${n}`,
  xT: 'threads in the grid', xS: 'numbers in the array',
  bk: ['GB/s, the best point', 'threads give 80% of the speed', 'µs for the smallest launch'],
  bt0: (n, N, g, lat) => `First point: ${n} threads, each with two 4-byte loads in flight. By Little's law the latency is about ${n} · 8 bytes / ${g} GB/s ≈ ${lat} ns, a rough estimate of your GPU's memory latency.`,
  bt1: (n, kb, us) => `An array of ${n} numbers is ${kb} KiB of traffic, yet the kernel still takes ${us} µs, and almost all of that time is the cost of the launch. Compilers fuse small operations into one kernel for this reason.`,
  btM: 'The dashed line is a model GPU with 500 GB/s, 600 ns latency and 8 µs per launch, to show the shape of the curve. Run the measurement to see your own.',
};

/* ---------- colours for canvas, read from the CSS variables ---------- */
const probe = document.createElement('i'); probe.hidden = true; document.body.append(probe);
const rgb = v => { probe.style.color = `var(${v})`; const s = getComputedStyle(probe).color, n = (s.match(/[\d.]+/g) || [0, 0, 0]).map(Number); return s.startsWith('color(') ? n.slice(0, 3).map(x => x * 255) : n.slice(0, 3); };
const mixc = (a, b, p) => { const A = rgb(a), B = rgb(b); return `rgb(${A.map((x, i) => Math.round(x * p + B[i] * (1 - p))).join(',')})`; };
const themeHooks = [];
const onTheme = () => themeHooks.forEach(f => safe(f));
new MutationObserver(onTheme).observe(document.documentElement, {attributes: true, attributeFilter: ['data-theme']});
try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', onTheme); } catch (e) {}

/* ---------- a line chart in SVG, drawn at the element's width ---------- */
const nice = r => { const p = 10 ** Math.floor(Math.log10(r)); return [1, 2, 2.5, 5, 10].map(m => m * p).find(v => v >= r - 1e-12); };
/* decimals a tick label needs so that neighbouring ticks never print alike (a step of 0.5 or 2.5 needs one) */
const tickD = s => Number.isInteger(Math.round(s * 1e6) / 1e6) ? 0 : Number.isInteger(Math.round(s * 1e7) / 1e6) ? 1 : 2;
function lineChart(svg, o) {
  const W = svg.clientWidth, H = svg.clientHeight; if (!W || !H) return;
  const ml = 48, mr = 12, mt = 32, mb = 46, pw = W - ml - mr, ph = H - mt - mb;
  const pts = o.series.flatMap(s => s.pts), fx = o.xlog ? Math.log2 : v => v;
  const xv = pts.map(p => fx(p.x)), x0 = Math.min(...xv), x1 = Math.max(...xv);
  const top = Math.max(...pts.map(p => p.y), o.hline ? o.hline.y : 0, 1e-9) * 1.06, step = nice(top / 5), ymax = Math.ceil(top / step) * step;
  const X = v => ml + (fx(v) - x0) / (x1 - x0 || 1) * pw, Y = v => mt + ph - v / ymax * ph;
  let g = `<text class="ax" x="4" y="14">${esc(o.ylab)}</text>`;
  for (let v = 0; v <= ymax + step / 2; v += step) g += `<line x1="${ml}" x2="${W - mr}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--ln)"/><text class="ax" x="${ml - 6}" y="${Y(v) + 4}" text-anchor="end">${nf(v, tickD(step))}</text>`;
  // skip ticks until the widest label fits between two shown ticks (Russian labels are longer)
  const lw = Math.max(...o.xticks.map(v => String(o.xfmt(v)).length)) * 7.9 + 10, gap = pw / Math.max(1, o.xticks.length - 1);
  const every = Math.max(W < 420 ? 3 : W < 640 ? 2 : 1, Math.ceil(lw / gap));
  o.xticks.forEach((v, i) => { if (i % every === 0) g += `<text class="ax" x="${X(v)}" y="${mt + ph + 18}" text-anchor="${X(v) > W - mr - 24 ? 'end' : X(v) < ml + 12 ? 'start' : 'middle'}">${esc(o.xfmt(v))}</text>`; });
  g += `<text x="${ml + pw / 2}" y="${H - 6}" text-anchor="middle" style="fill:var(--mut)">${esc(o.xlab)}</text>`;
  if (o.hline) g += `<line x1="${ml}" x2="${W - mr}" y1="${Y(o.hline.y)}" y2="${Y(o.hline.y)}" stroke="var(--au)" stroke-dasharray="5 4"/><text x="${W - mr}" y="${Y(o.hline.y) - 6}" text-anchor="end" style="fill:var(--au)">${esc(o.hline.label)}</text>`;
  o.series.forEach(s => {
    g += `<polyline fill="none" stroke="${s.c}" stroke-width="2.5"${s.dash ? ` stroke-dasharray="${s.dash}"` : ''} points="${s.pts.map(p => X(p.x).toFixed(1) + ',' + Y(p.y).toFixed(1)).join(' ')}"/>`;
    if (s.tip) g += s.pts.map(p => `<circle cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="4" fill="${s.c}"><title>${esc(s.tip(p))}</title></circle>`).join('');
  });
  svg.innerHTML = g;
}

/* ---------- hero: one SM scheduler hiding memory latency ---------- */
const H = {W: 8, L: 400, C: 16};
function simulate(W, L, C, T) {
  /* state per warp and cycle: 1 computes, 2 issues a load, 3 waits for memory, 0 ready but not chosen */
  const st = new Uint8Array(W * T), ready = new Int32Array(W), rem = new Int32Array(W), iss = new Uint8Array(T);
  let cur = -1;
  for (let t = 0; t < T; t++) {
    let p = -1;
    if (cur >= 0 && ready[cur] <= t) p = cur; else for (let w = 0; w < W; w++) if (ready[w] <= t) { p = w; break; }
    for (let w = 0; w < W; w++) st[w * T + t] = w === p ? (rem[w] > 0 ? 1 : 2) : (ready[w] > t ? 3 : 0);
    if (p >= 0) { iss[t] = 1; if (rem[p] > 0) { rem[p]--; ready[p] = t + 1; } else { rem[p] = C; ready[p] = t + 1 + L; } }
    cur = p;
  }
  return {st, iss};
}
function fitCanvas(cv) { const r = cv.getBoundingClientRect(), d = window.devicePixelRatio || 1; cv.width = Math.max(1, Math.round(r.width * d)); cv.height = Math.max(1, Math.round(r.height * d)); return {x: cv.getContext('2d'), w: cv.width, h: cv.height}; }
function drawHero() {
  const {W, L, C} = H, Tshow = Math.max(500, Math.round(2.6 * (L + C + 1))), T = Math.max(Tshow, 8 * (L + C + 1));
  const r = simulate(W, L, C, T);
  /* count over a whole number of rounds of L + C + 1 cycles, after a warm-up, so the share is not skewed by a partial round */
  const P = L + C + 1, t0 = Math.floor(T / 3), n = Math.max(1, Math.floor((T - t0) / P));
  let busy = 0; for (let t = t0; t < t0 + n * P; t++) busy += r.iss[t];
  const util = busy / (n * P), theo = Math.min(1, W * (C + 1) / (C + 1 + L));
  $('uB').textContent = nf(util * 100) + '%'; $('uF').textContent = nf(theo * 100) + '%'; const need = Math.ceil((C + 1 + L) / (C + 1)); $('uN').textContent = nf(need) + (need > 32 ? S_.unMore : '');
  $('tl0').textContent = S_.cyc(0); $('tlT').textContent = S_.cyc(nf(Tshow));
  const c = {1: mixc('--cu', '--cu', 1), 2: mixc('--ink', '--ink', 1), 3: mixc('--te', '--s2', .35), 0: mixc('--off', '--off', 1)};
  const A = fitCanvas($('cvW')), x = A.x, sx = A.w / Tshow, rh = A.h / W, gap = rh > 5 ? Math.max(1, rh * .15) : 0;
  x.clearRect(0, 0, A.w, A.h);
  for (let w = 0; w < W; w++) {
    let s = 0; const b = w * T;
    for (let t = 1; t <= Tshow; t++) if (t === Tshow || r.st[b + t] !== r.st[b + s]) { x.fillStyle = c[r.st[b + s]]; x.fillRect(Math.floor(s * sx), w * rh, Math.ceil((t - s) * sx), rh - gap); s = t; }
  }
  const B = fitCanvas($('cvS')), y = B.x, sy = B.w / Tshow;
  y.fillStyle = mixc('--s2', '--s2', 1); y.fillRect(0, 0, B.w, B.h); y.fillStyle = c[1];
  let s = -1;
  for (let t = 0; t <= Tshow; t++) { const on = t < Tshow && r.iss[t]; if (on && s < 0) s = t; if (!on && s >= 0) { y.fillRect(Math.floor(s * sy), 0, Math.ceil((t - s) * sy), B.h); s = -1; } }
}
const heroIn = () => { H.W = +$('hW').value; H.L = +$('hL').value; H.C = +$('hC').value; $('vW').textContent = H.W; $('vL').textContent = H.L; $('vC').textContent = H.C; safe(drawHero); };
['hW', 'hL', 'hC'].forEach(id => $(id).addEventListener('input', heroIn));
heroIn();
const roHero = new ResizeObserver(() => safe(drawHero)); roHero.observe($('tlF'));
themeHooks.push(drawHero);

/* ---------- predict answer: recorded times at small and large n ---------- */
const SIZE = rec('01-workers_saxpy', 'size'), BLOCK = rec('01-workers_saxpy', 'block'), META = recMeta('01-workers_saxpy');
safe(() => {
  if (!SIZE) return;
  const at = n => SIZE.find(p => p.n === n);
  $('pA').innerHTML = [1024, 65536, 67108864].map((n, i) => { const p = at(n); return p ? `<div><b>${nf(p.ms * 1000, p.ms < .1 ? 2 : 0)} ${S_.us}</b>${S_.pA[i]}</div>` : ''; }).join('');
  const a = at(1024), b = at(65536);
  if (a && b) $('pX').textContent = nf(b.ms / a.ms, 2);
});

/* ---------- anatomy: zoom from the GPU to one thread ---------- */
const AN = {lv: 0, p: 0, tick: 0, wid: 4, lane: 5, tm: null, sm: 0};
const aval = (w, l) => nf(((w * 32 + l) * 37 % 97) / 10 + 1, 1);
const wready = i => (i * 5 + AN.tick) % 3 === 0;
function anDiag() {
  const lv = AN.lv;
  if (lv === 0) {
    const t = o => Array.from({length: 34}, (_, i) => `<button data-go="1" data-sm="${i + o}" tabindex="${i + o === AN.sm ? 0 : -1}" aria-label="SM ${i + o}"></button>`).join('');
    return `<div class="box hst">${S_.host}</div><div class="bus"><span>${S_.bus}</span></div><div class="chp"><div class="box mm">${S_.dram}</div><div class="smg">${t(0)}</div><div class="box l2b">${S_.l2}</div><div class="smg">${t(34)}</div><div class="box mm">${S_.dram2}</div></div><p class="atg">${S_.smHint}</p>`;
  }
  if (lv === 1) return `<div class="pts">${[0, 1, 2, 3].map(i => `<button class="pt" data-go="2" data-p="${i}"><span class="ph">${S_.part(i)}</span><span class="rf">${S_.regs}</span><span class="ln">${'<i></i>'.repeat(16)}</span><span class="un">${S_.units.map(u => `<i>${u}</i>`).join('')}</span></button>`).join('')}</div><div class="box l1b">${S_.l1}</div><p class="atg">${S_.partHint}</p>`;
  if (lv === 2) {
    const rd = []; for (let i = 0; i < 8; i++) if (wready(i)) rd.push(i);
    const go = rd.length ? rd[AN.tick % rd.length] : 0, wid = go * 4 + AN.p;
    const w = Array.from({length: 8}, (_, i) => { const g = i === go, r = wready(i); return `<div class="${g ? 'go' : r ? '' : 'wt'}">${S_.warp(i * 4 + AN.p)}<span>${S_.st[g ? 0 : r ? 1 : 2]}</span></div>`; }).join('');
    const ln = Array.from({length: 32}, (_, l) => `<button data-go="3" data-w="${wid}" data-l="${l}"><b>${aval(wid, l)}</b>${wid * 32 + l}</button>`).join('');
    return `<div class="a2"><div class="wl">${w}</div><div><div class="ci">FFMA r4, r1, r2, r4<span>${S_.ffma(wid)}</span></div><div class="lg">${ln}</div><p class="atg">${S_.schedHint(AN.p)}</p></div></div>`;
  }
  const wid = AN.wid, l = AN.lane, blk = Math.floor(wid / 8), tx = (wid % 8) * 32 + l;
  const regs = [['r0', tx], ['r1', nf((l + 1) / 2, 1)], ['r2', nf(2, 1)], ['r3', blk], ['r4', aval(wid, l)], ['r5', '…'], ['r6', '…'], ['r7', '…']];
  return `<div class="ci">${S_.thr(tx, blk)}<span>${S_.thrSub(wid, l)}</span></div><div class="atg" style="text-align:left">${S_.regsL}</div><div class="rg">${regs.map(r => `<div><span>${r[0]}</span> ${r[1]}</div>`).join('')}</div><div class="acc">${S_.acc.map(a => `<div class="${a[0] ? 'y' : 'n'}"><b>${a[0] ? '✓' : '✗'}</b>${a[1]}</div>`).join('')}</div>`;
}
function anDraw(full) {
  const D = $('aD'), act = document.activeElement, had = D.contains(act) ? [...D.querySelectorAll('button')].indexOf(act) : -1;
  D.innerHTML = anDiag();
  if (had >= 0) { const bs = D.querySelectorAll('button'), b = full ? (D.querySelector('[tabindex="0"]') || bs[0]) : bs[had]; if (b) b.focus({preventScroll: !full}); }
  if (!full) return;
  [...$('aC').children].forEach((b, i) => { b.classList.toggle('on', i === AN.lv); b.setAttribute('aria-pressed', i === AN.lv); });
  const s = S_.aside[AN.lv];
  $('aS').innerHTML = `<h3>${s.h}</h3>${s.t}<div class="kv" style="margin-top:12px">${s.k.map(a => `<div><b>${a[0]}</b>${a[1]}</div>`).join('')}</div><div class="apg"><b>${S_.inProg}</b>${s.pg}</div>`;
  [...$('aM').children].forEach((r, i) => r.classList.toggle('on', i === AN.lv));
  [...$('aL').children].forEach((r, i) => r.classList.toggle('on', [[2, 3], [1], [0], [0]][i].includes(AN.lv)));
  clearInterval(AN.tm);
  if (AN.lv === 2 && !RM) AN.tm = setInterval(() => { if (document.hidden) return; AN.tick++; anDraw(false); }, 1400);
}
const anGo = lv => { AN.lv = lv; anDraw(true); };
seg($('aC'), S_.lv, 0, anGo);
$('aD').addEventListener('keydown', e => {
  const b = e.target.closest('.smg button'); if (!b) return;
  const d = {ArrowRight: 1, ArrowLeft: -1, ArrowDown: 17, ArrowUp: -17, Home: -99, End: 99}[e.key]; if (d == null) return;
  e.preventDefault();
  const bs = [...$('aD').querySelectorAll('.smg button')], i = Math.max(0, Math.min(bs.length - 1, +b.dataset.sm + d));
  bs.forEach(x => x.tabIndex = -1); bs[i].tabIndex = 0; AN.sm = i; bs[i].focus();
});
$('aD').addEventListener('click', e => {
  const b = e.target.closest('[data-go]'); if (!b) return;
  if (b.dataset.p != null) AN.p = +b.dataset.p;
  if (b.dataset.l != null) { AN.lane = +b.dataset.l; AN.wid = +b.dataset.w; }
  anGo(+b.dataset.go);
});
$('aM').innerHTML = S_.map.map((r, i) => `<button class="mr" data-i="${i}"><span><b>${r[0][0]}</b>${r[0][1]}</span><i aria-hidden="true">↔</i><span><b>${r[1][0]}</b>${r[1][1]}</span></button>`).join('');
$('aM').addEventListener('click', e => { const b = e.target.closest('.mr'); if (b) anGo(+b.dataset.i); });
safe(() => {
  const size = [1020, 96 * 1024, 5.5 * 2 ** 20, 11 * 2 ** 30], lmax = Math.log2(size[3]);
  $('aL').innerHTML = S_.mem.map((m, i) => `<div><span>${m[0]}<small>${m[1]}</small></span><s style="width:${(Math.log2(size[i]) / lmax * 100).toFixed(1)}%"></s><em>${m[2]}</em></div>`).join('');
});
safe(() => anDraw(true));

/* ---------- Little's law ---------- */
const PRE = [{bw: 616, sm: 68, wp: 32, lat: 500}, {bw: 1008, sm: 128, wp: 48, lat: 600}, {bw: 3350, sm: 132, wp: 64, lat: 700}];
const LI = {...PRE[0]};
function drawLittle() {
  const bytes = LI.bw * LI.lat, perSM = bytes / LI.sm, loads = perSM / 128, ilp = loads / LI.wp;
  $('lK').innerHTML = [[nf(bytes / 1000), S_.lk[0]], [nf(perSM / 1000, 1), S_.lk[1]], [nf(loads), S_.lk[2]], [nf(Math.max(1, ilp), 1), S_.lk[3]]].map(a => `<div><b>${a[0]}</b>${a[1]}</div>`).join('');
  const n = Math.min(Math.round(loads), 400);
  $('lPkL').textContent = S_.lpk(nf(Math.round(loads)), Math.round(loads), LI.wp);
  $('lPk').innerHTML = Array.from({length: n}, (_, i) => `<i class="${i >= LI.wp ? 'w' : ''}"></i>`).join('');
  $('lT').textContent = ilp > 1 ? S_.lt1(LI.wp, nf(Math.round(loads)), ilp) : S_.lt0;
}
function littleSet(i) { Object.assign(LI, PRE[i]); $('lB').value = LI.bw; $('lL').value = LI.lat; $('lS').value = LI.sm; drawLittle(); }
seg($('lP'), S_.pre, 0, littleSet);
[['lB', 'bw'], ['lL', 'lat'], ['lS', 'sm']].forEach(([id, k]) => $(id).addEventListener('input', () => { const v = +$(id).value; if (v > 0) { LI[k] = v; drawLittle(); } }));
safe(() => littleSet(0));

/* ---------- grid painter ---------- */
const GW = 20, GH = 12, BL = [[4, 4], [8, 4], [8, 8], [16, 2], [32, 1], [16, 16]];
const HUE = ['--cu', '--te', '--au', '--hf', '--hp', '--hs', '--hk', '--rd'];
const GP = {b: 2, mode: 0, sel: [1, 1, 2, 1], lang: 0};
function drawGrid() {
  const [bx, by] = BL[GP.b], gx = Math.ceil(GW / bx), gy = Math.ceil(GH / by), nt = bx * by, nw = Math.ceil(nt / 32);
  let [sbx, sby, stx, sty] = GP.sel; sbx = Math.min(sbx, gx - 1); sby = Math.min(sby, gy - 1); stx = Math.min(stx, bx - 1); sty = Math.min(sty, by - 1); GP.sel = [sbx, sby, stx, sty];
  $('gG').style.gridTemplateColumns = `repeat(${gx},auto)`;
  let h = '';
  for (let Y = 0; Y < gy; Y++) for (let X = 0; X < gx; X++) {
    const bc = HUE[(X + Y * gx) % HUE.length];
    h += `<div class="pb" style="--c:var(${bc});grid-template-columns:repeat(${bx},auto)">`;
    for (let ty = 0; ty < by; ty++) for (let tx = 0; tx < bx; tx++) {
      const x = X * bx + tx, y = Y * by + ty, off = x >= GW || y >= GH, tid = ty * bx + tx, wi = Math.floor(tid / 32);
      const cc = GP.mode ? `var(${HUE[(wi * 3 + 1) % HUE.length]})` : `var(${bc})`, sel = X === sbx && Y === sby && tx === stx && ty === sty;
      h += `<button class="pc${off ? ' off' : ''}${sel ? ' sel' : ''}" style="--c:${cc}" data-s="${X},${Y},${tx},${ty}" tabindex="${sel ? 0 : -1}" aria-label="${S_.gAria(tx, ty, X, Y)}"${sel ? ' aria-current="true"' : ''}></button>`;
    }
    h += '</div>';
  }
  const keep = $('gG').contains(document.activeElement);
  $('gG').innerHTML = h;
  if (keep) $('gG').querySelector('.pc.sel')?.focus({preventScroll: true});
  const tot = gx * gy * nt, idle = tot - GW * GH, last = nt - (nw - 1) * 32, lanes = gx * gy * nw * 32, il = lanes - GW * GH;
  $('gK').innerHTML = [[`${gx} × ${gy}`, S_.gk[0]], [nf(tot), S_.gk[1](tot)], [nf(idle), S_.gk[2](idle, nf(idle / tot * 100))], [`${nw}`, S_.gk[3](nw, last)], [nf(il), S_.gk[4](il, nf(il / lanes * 100))]].map(a => `<div><b>${a[0]}</b>${a[1]}</div>`).join('');
  const x = sbx * bx + stx, y = sby * by + sty, tid = sty * bx + stx, off = x >= GW || y >= GH;
  $('gR').innerHTML = `blockIdx  = (${sbx}, ${sby})    threadIdx = (${stx}, ${sty})\nx = blockIdx.x·blockDim.x + threadIdx.x = ${sbx}·${bx} + ${stx} = <b>${x}</b>\ny = blockIdx.y·blockDim.y + threadIdx.y = ${sby}·${by} + ${sty} = <b>${y}</b>\n` + (off ? esc(S_.gOff) : S_.gOn(y * GW + x)) + `\n${S_.gIn(`${sty}·${bx} + ${stx} = ${tid}`, Math.floor(tid / 32), tid % 32)}`;
  drawCode();
}
function drawCode() {
  const [bx, by] = BL[GP.b], gx = Math.ceil(GW / bx), gy = Math.ceil(GH / by);
  const L = [
`__global__ void add(const float* a, const float* b, float* c, int W, int H) {
  int x = blockIdx.x * blockDim.x + threadIdx.x;
  int y = blockIdx.y * blockDim.y + threadIdx.y;
  if (x < W && y < H) {
    int k = y * W + x;
    c[k] = a[k] + b[k];
  }
}
${RU ? `// запуск: сетка ${gx}×${gy} блоков по ${bx}×${by} потоков` : `// launch: a grid of ${gx}×${gy} blocks of ${bx}×${by} threads`}
add<<<dim3(${gx}, ${gy}), dim3(${bx}, ${by})>>>(a, b, c, 20, 12);`,
`@compute @workgroup_size(${bx}, ${by})
fn add(@builtin(global_invocation_id) g: vec3u) {
  if (g.x < 20u && g.y < 12u) {
    let k = g.y * 20u + g.x;
    c[k] = a[k] + b[k];
  }
}
${RU ? '// запуск' : '// launch'}: pass.dispatchWorkgroups(${gx}, ${gy});`,
`@triton.jit
def add(a, b, c, n, BLOCK: tl.constexpr):
    pid = tl.program_id(0)                 ${RU ? '# индекс программы (блока)' : '# program ID (block index)'}
    offs = pid * BLOCK + tl.arange(0, BLOCK)
    mask = offs < n                        ${RU ? '# то же if, сразу для всего блока' : '# the same if, for the whole block'}
    x = tl.load(a + offs, mask=mask)
    y = tl.load(b + offs, mask=mask)
    tl.store(c + offs, x + y, mask=mask)
${RU ? '# потоки внутри блока Triton раскладывает сам (num_warps)' : '# Triton lays threads out inside the block itself (num_warps)'}
add[(triton.cdiv(240, ${bx * by}),)](a, b, c, 240, BLOCK=${bx * by})`];
  $('gCode').dataset.hl = ['cuda', 'wgsl', 'python'][GP.lang];
  $('gCode').textContent = L[GP.lang];
}
seg($('gB'), BL.map(b => `${b[0]}×${b[1]}`), GP.b, i => { GP.b = i; drawGrid(); });
seg($('gM'), S_.gm, 0, i => { GP.mode = i; drawGrid(); });
seg($('gL'), ['CUDA', 'WGSL', 'Triton'], 0, i => { GP.lang = i; drawCode(); });
$('gG').addEventListener('click', e => { const b = e.target.closest('.pc'); if (!b) return; GP.sel = b.dataset.s.split(',').map(Number); drawGrid(); $('gG').querySelector('.pc.sel')?.focus(); });
/* keyboard and touch: move the selected thread over the whole grid (x across, y down) */
function gridMove(dx, dy, lin) {
  const [bx, by] = BL[GP.b], gx = Math.ceil(GW / bx), gy = Math.ceil(GH / by), WX = gx * bx, HY = gy * by;
  const [sbx, sby, stx, sty] = GP.sel;
  let x = sbx * bx + stx, y = sby * by + sty;
  if (lin) { const k = Math.max(0, Math.min(WX * HY - 1, y * WX + x + lin)); x = k % WX; y = Math.floor(k / WX); }
  else { x = Math.max(0, Math.min(WX - 1, x + dx)); y = Math.max(0, Math.min(HY - 1, y + dy)); }
  GP.sel = [Math.floor(x / bx), Math.floor(y / by), x % bx, y % by]; drawGrid();
}
$('gG').addEventListener('keydown', e => {
  const m = {ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1]}[e.key]; if (!m) return;
  e.preventDefault(); gridMove(m[0], m[1], 0);
});
$('gPrev').addEventListener('click', () => gridMove(0, 0, -1));
$('gNext').addEventListener('click', () => gridMove(0, 0, 1));
safe(drawGrid);

/* ---------- waves of blocks ---------- */
const WS = [4, 8, 16], WRS = [1, 2, 4], WV = {s: 1, r: 1};
function drawWaves() {
  const sm = WS[WV.s], res = WRS[WV.r], B = +$('wN').value, slots = sm * res, waves = Math.ceil(B / slots), eff = B / (waves * slots), free = waves * slots - B;
  $('wNv').textContent = B;
  $('wK').innerHTML = [[nf(waves), S_.wk[0](waves)], [nf(eff * 100) + '%', S_.wk[1]], [nf(free), S_.wk[2](free)]].map(a => `<div><b>${a[0]}</b>${a[1]}</div>`).join('');
  let h = '';
  for (let s = 0; s < sm; s++) for (let r = 0; r < res; r++) {
    const slot = s * res + r; let cells = '';
    for (let w = 0; w < waves; w++) { const b = w * slots + slot; cells += b < B ? `<i class="${w === waves - 1 && waves > 1 ? 'l' : ''}">${b}</i>` : '<i class="e"></i>'; }
    h += `<div class="wr${r === 0 && s > 0 ? ' sep' : ''}"><span>${r === 0 ? 'SM ' + s : ''}</span><div class="wc">${cells}</div></div>`;
  }
  $('wV').innerHTML = h;
}
seg($('wS'), WS.map(String), WV.s, i => { WV.s = i; drawWaves(); });
seg($('wR'), WRS.map(String), WV.r, i => { WV.r = i; drawWaves(); });
$('wN').addEventListener('input', drawWaves);
safe(drawWaves);

/* ---------- recorded run: saxpy across sizes and block sizes ---------- */
const PEAK = 616;
function drawRec() {
  if (!SIZE) return;
  lineChart($('rC'), {
    xlog: true, xticks: SIZE.map(p => p.n), xfmt: S_.fx, xlab: S_.xN, ylab: S_.yG,
    hline: {y: PEAK, label: S_.peak},
    series: [{c: 'var(--cu)', pts: SIZE.map(p => ({x: p.n, y: p.gbps, ms: p.ms})), tip: S_.tipS}],
  });
}
safe(() => {
  if (!SIZE || !BLOCK) return;
  const dev = META ? esc(META.device) : '';
  $('rL').innerHTML = `<span class="tag rec">${G.t('recorded')}</span> ${S_.sizeL} · ${dev}`;
  $('rBL').innerHTML = `<span class="tag rec">${G.t('recorded')}</span> ${S_.blockL}`;
  const best = Math.max(...SIZE.map(p => p.gbps)), floor = SIZE.slice(0, 4).reduce((a, p) => a + p.ms, 0) / 4;
  const knee = SIZE.find(p => p.gbps >= .8 * best), flat = SIZE.filter(p => p.ms < 1.2 * floor).pop();
  $('rK').innerHTML = [[nf(floor * 1000, 1), S_.rk[0]], [nf(best), S_.rk[1]], [nf(best / PEAK * 100) + '%', S_.rk[2]]].map(a => `<div><b>${a[0]}</b>${a[1]}</div>`).join('');
  $('rFloor').textContent = nf(floor * 1000, 1);
  $('rKnee').textContent = nf(knee.n);
  $('rKneeMB').textContent = nf(8 * knee.n / 1048576);
  const dram = SIZE.find(p => 8 * p.n > 5.5 * 1048576); $('rDram').textContent = dram ? nf(dram.n) : '—';
  $('rFlat').textContent = nf(flat.n);
  $('rFlatB').textContent = nf(flat.n / 256);
  $('rPct').textContent = nf(best / PEAK * 100);
  const bb = Math.max(...BLOCK.map(p => p.gbps));
  bars($('rB'), BLOCK.map(p => ({label: `${S_.blk} ${p.block}`, value: p.gbps, cls: p.gbps > .97 * bb ? 'lo' : '', text: nf(p.gbps) + ' ' + S_.gbs})));
  const b32 = BLOCK[0];
  $('rBT').textContent = S_.blockCap(b32.block, nf(b32.gbps / bb * 100) + '%');
  drawRec();
  new ResizeObserver(() => safe(drawRec)).observe($('rF'));
});

/* ---------- live bench: bandwidth against threads and against size ---------- */
const WGS = 256, SZ = [4, 8, 16];
const KERNEL = $('bK').textContent;
const B = {exp: 0, sz: 1, res: store('workers.res') || {thr: null, size: null, name: ''}, busy: false, g: null};
const model = e => {
  const bw = 500e9, lat = 600e-9, pts = [];
  if (e === 0) { for (let t = 256; t <= 1 << 21; t *= 2) pts.push({x: t, y: Math.min(bw, t * 8 / lat) / 1e9}); return pts; }
  for (let k = 12; k <= 24; k++) { const n = 2 ** k, t = 8e-6 + 12 * n / bw; pts.push({x: n, y: 12 * n / t / 1e9}); }
  return pts;
};
function drawBench() {
  const mine = B.exp === 0 ? B.res.thr : B.res.size, pts = mine || model(B.exp);
  $('bL').innerHTML = (mine ? `<span class="tag live">${G.t('live')}</span> ` : `<span class="tag mod">${G.t('model')}</span> `) + (B.exp === 0 ? S_.bL0 : S_.bL1) + ' · ' + (mine ? S_.liveL(esc(B.res.name)) : S_.modelL);
  lineChart($('bC'), {
    xlog: true, xticks: pts.map(p => p.x), xfmt: S_.fx, xlab: B.exp === 0 ? S_.xT : S_.xS, ylab: S_.yG,
    series: [{c: mine ? 'var(--cu)' : 'var(--au)', dash: mine ? '' : '6 5', pts, tip: p => `${S_.fx(p.x)}: ${nf(p.y, 1)} ${S_.gbs}`}],
  });
  const best = Math.max(...pts.map(p => p.y));
  const kv = [[nf(best, best < 10 ? 1 : 0), S_.bk[0]]];
  let txt;
  if (B.exp === 0) {
    const knee = pts.find(p => p.y >= .8 * best), f = pts[0], lat = f.x * 8 / (f.y * 1e9) * 1e9;
    kv.push([S_.fx(knee.x), S_.bk[1]]);
    txt = S_.bt0(S_.fx(f.x), f.x, nf(f.y, 2), nf(lat));
  } else {
    const f = pts[0], us = 12 * f.x / (f.y * 1e9) * 1e6;
    kv.push([nf(us, 1), S_.bk[2]]);
    txt = S_.bt1(S_.fx(f.x), nf(12 * f.x / 1024), nf(us, 1));
  }
  $('bKV').innerHTML = kv.map(a => `<div><b>${a[0]}</b>${a[1]}</div>`).join('');
  $('bT').textContent = mine ? txt : S_.btM;
}
new ResizeObserver(() => safe(drawBench)).observe($('bF'));
seg($('bE'), S_.exps, 0, i => { B.exp = i; safe(drawBench); });
seg($('bZ'), SZ.map(S_.szs), B.sz, i => { B.sz = i; });
async function initBench() {
  const g = await gpu($('bSt'));
  if (!g) return;
  const pipe = g.dev.createComputePipeline({layout: 'auto', compute: {module: g.dev.createShaderModule({code: KERNEL}), entryPoint: 'main'}});
  B.g = {...g, pipe, short: g.info.description || g.info.vendor || g.name};
  $('bRun').disabled = false;
}
async function runBench() {
  if (!B.g || B.busy) return;
  B.busy = true; $('bRun').setAttribute('aria-disabled', 'true');
  const {dev, pipe} = B.g, N = SZ[B.sz] * 1048576, exp = B.exp;
  const mk = seed => {
    const b = dev.createBuffer({size: N * 4, usage: GPUBufferUsage.STORAGE, mappedAtCreation: !!seed});
    if (seed) { const a = new Uint32Array(b.getMappedRange()); let s = seed; for (let i = 0; i < a.length; i++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; a[i] = (s >>> 0) & 0x3f7fffff; } b.unmap(); }
    return b;
  };
  const ba = mk(12345), bb = mk(67890), bc = mk(0);
  const ub = dev.createBuffer({size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST});
  const bg = dev.createBindGroup({layout: pipe.getBindGroupLayout(0), entries: [ba, bb, bc, ub].map((b, i) => ({binding: i, resource: {buffer: b}}))});
  const cap = Math.min(65535, Math.ceil(N / WGS)), plan = [];
  if (exp === 0) { for (let w = 1; w < cap; w *= 2) plan.push({n: N, w}); plan.push({n: N, w: cap}); }
  else for (let k = 12; 2 ** k <= N; k++) { const n = 2 ** k; plan.push({n, w: Math.min(65535, Math.ceil(n / WGS))}); }
  const pts = [];
  try {
    for (let i = 0; i < plan.length; i++) {
      const p = plan[i];
      $('bSt').innerHTML = S_.measuring(i + 1, plan.length);
      dev.queue.writeBuffer(ub, 0, new Uint32Array([p.n, p.w * WGS, 0, 0]));
      const t = await timeIt(dev, pass(pipe, bg, p.w));
      pts.push({x: exp === 0 ? p.w * WGS : p.n, y: 12 * p.n / t / 1e9});
      $('bPr').style.width = ((i + 1) / plan.length * 100) + '%';
      if (exp === 0) B.res.thr = pts.slice(); else B.res.size = pts.slice();
      B.res.name = B.g.short; safe(drawBench);
    }
    store('workers.res', B.res);
    $('bSt').innerHTML = S_.done(esc(B.g.short));
  } catch (e) { $('bSt').innerHTML = S_.broke + esc(e.message || e); }
  [ba, bb, bc, ub].forEach(b => b.destroy());
  B.busy = false; $('bRun').removeAttribute('aria-disabled'); $('bRun').disabled = !B.g;
}
$('bRun').textContent = S_.run;
$('bRun').addEventListener('click', runBench);
safe(drawBench);
initBench();
}
