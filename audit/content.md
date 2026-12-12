# Content audit before publication

Scope: README.md, site-src/AUTHORING.md, runs/2026-12-12 (README, every TSV, the text records),
programs/*/*.cu and programs/run.sh, every page in site-src/pages/{en,ru} and its script in
site-src/js. Checked for provenance of numbers, technical correctness, literature claims,
unpublished research, translation fidelity, repository rules and internal links.

## How it was checked

- Every Predict block's `data-right` was recomputed from the TSV records by a script
  (17 Predicts with a recorded answer, in both languages): 0 disagreements. The exercises page
  computes its answers from `window.REC` at run time; the same rules applied to the records give
  the same options (error ratio x119 gives option C, the plain counter reaches at most 45 of
  1 048 576 increments and gives option C, and the orderings match the recorded times).
- Every decimal value in the records was searched for in page prose and in the scripts: none is
  typed in by hand (the only hits are the exercise numbers 11.1 and 11.2 in the instructors page).
- Every internal `href` and `#anchor` of the built site, both languages, was resolved against the
  built pages, including ids created by page scripts: 0 broken links. Every link whose text says
  "chapter N" was checked against site-src/chapters.json: 0 mismatches.
- The id lists and `data-right` values of each EN page and its RU page were compared. The only
  difference is the alphabet index of the glossary (Latin letters in EN, Cyrillic in RU), which is
  intended; the term ids match.
- Vendor figures were checked against the Turing architecture whitepaper (Table 1): 68 SMs,
  4352 FP32 lanes, 1545 MHz boost, 616 GB/s, 13.4 TFLOP/s FP32, 107.6 / 53.8 TFLOP/s FP16 tensor
  with FP16 / FP32 accumulate, 5632 KB L2. PCIe 3.0 x16 is confirmed by nvidia-smi.txt.
- Venues and years of every cited paper were checked against the publishers' records.
- Programs were read for bugs that would make a recorded number wrong: none found.
- `node --check` passes for every script; `python3 site-src/build.py` (full build) and the build
  into a scratch directory pass; the build's leak check finds no local paths in docs/.

## Problems found and fixed

### Wrong numbers or reasoning

- profiling, "Think it through" (EN, RU): the fused/unfused byte counts were 28 and 16, so the text
  said intensity rises by 1.75. The program counts 32n and 16n bytes (the run README records this
  correction). Now "from 32 to 16", "intensity doubles", "should take half the time".
- profiling.js, fusion explanation: "7 arrays of n floats" became "8 accesses of n floats
  (mul reads 2 and writes 1, add 2 and 1, gelu 1 and 1), as the program reports them" (EN, RU).
- index.js, the four opening questions: the right answers were hard-coded. They are now derived from
  the records when a reader answers. The memory question's middle option "about half" did not
  contain the recorded 69%; it is now "between a half and three quarters" (EN, RU).
- reduction, step 7 (page and reduction.js, EN, RU): "just enough blocks to fill the GPU" was not
  what the program does (544 blocks, two waves). Now "a fixed grid sized to the GPU rather than to
  the data".
- warp, "Think it through" (EN, RU): the answer claimed 8-wide blocks would multiply edge warps.
  With an image width of 1000, 8 x 32 blocks leave no warp straddling the edge, and each warp reads
  four 32-byte row pieces, the same number of sectors. Rewritten.
- fusion (EN, RU): "Chapter 12 builds a backend that does this" referred to a matmul epilogue;
  chapter 12 fuses element-wise chains. Reworded.

### Technical statements

- tensor, error paragraph (EN, RU): the error is now attributed to accumulation (and the final
  FP16 rounding of an FP16 result), not to input rounding, which matches how the program computes its
  reference.
- tensor, low-precision paragraph (EN, RU): scaling is per tensor for FP8 on Ada and Hopper and per
  small block for FP4 on Blackwell; FP4 e2m1 has 15 distinct values.
- tensor, instruction history (EN, RU): `ldmatrix` already exists on Turing (PTX 6.5, sm_75);
  Hopper `wgmma` reads B, and optionally A, from shared memory.
- tensor, WMMA on sm_75 (EN, RU): "compiled into several of these instructions" is now "four
  (HMMA.1688 in SASS)", stated as coming from published disassembly, since the record holds no
  SASS of the WMMA kernel.
- tensor, grouping of products (EN, RU): the page said one `m16n8k8` step adds 8 products inside
  the unit before rounding. The grouping is not documented, and published measurements of Volta and
  Turing report smaller groups. The text now says the grouping is undocumented and that the model
  uses groups of 8 as a stand-in. The model itself is labelled as a model and unchanged.
- tensor.js, error explanation (EN, RU): "published measurements of tensor-core arithmetic" is now
  cited by title ("Numerical behavior of NVIDIA tensor cores", PeerJ Computer Science, 2021, which
  measured V100, T4 and A100): additions truncate and keep no guard bits.
- attention (EN): "a whole warp group" (a Hopper term) became "a group of warps"; the RU text
  already said that.

### Chapter 13 (races): literature

- SuperCollider (PLDI 2026) and its figures (159x iGUARD, 178x racecheck, 5.88x SuperCollider)
  were verified: geometric means over 59 HeCBench programs on an RTX 6000 Ada, timed-out programs
  excluded. They stay, with the caption and the tools-table caption now stating exactly that, and
  adding that iGUARD's own paper reports 5.1x and CURD's paper 2.88x on their own benchmarks.
- racecheck was described as keeping a shadow cell per address. Its internals are not published;
  the detector paragraph and the tools table now say so.
- SuperCollider's mechanism is now "repeats each access after a random delay and compares the
  values", covering global and shared memory; "inside ptxas" was removed (not verifiable).
- CURD was described as removing checks from kernels or regions. Its static step only selects a
  cheaper algorithm (barrier-interval read/write sets for kernels with barriers only, otherwise
  vector clocks). Table row moved to the dynamic detectors and rewritten; prose rewritten.
- GRace: now "a linear constraint solver proves some shared-memory accesses race-free; assumes
  lockstep warps", with the note that lockstep is not guaranteed since Volta.
- Sources list: HiRace and Faial got their full titles and venues (SC 2024; CAV 2021), SuperCollider
  its full title. The caption "not all were checked against the originals" is replaced by
  "checked against the publishers' records".

### Chapter 13 (races): unpublished approach removed

The compiler section and its widget described per-access check removal with premises tested by
the host at every launch and passed to the detector as flags. That is unpublished work and was
removed:

- the three-step flow (compile time / every launch / detector) is now compile-time labelling,
  instrumentation of the remaining accesses, and a run;
- the annotated kernel (LG in races.js) now labels accesses only with published static facts:
  read-only buffer under the no-aliasing assumption that `__restrict__` states, own cell in a
  one-dimensional block, barrier interval with no writer, checked;
- the four static-analysis labs no longer say "checked at launch" or "launch test": a launch shape
  is now an explicit assumption given to the verifier (GPUVerify takes block and grid sizes), and
  aliasing is an assumption, with the counter-example showing why a tool that assumes it can miss
  a race;
- the verdict colour "proved given a check at launch" is now "proved under a stated assumption
  about the launch";
- the summary table's column "What it needs from the launch" is now "What it assumes"; the
  "Warp uniformity" row (merging the checks of a warp, which served only the removed scheme) was
  removed, the heading now says "one more technique", and "check removal" in the "Used in" column
  was replaced with GPUVerify, GRace and the read-only cache.

### Translation

All RU pages and RU strings in the scripts were compared with EN. Fixed: untranslated or
inconsistent terms (CUDA streams vs threads, atomic operations, copy engine, tile in the matmul
chapter, sectors, banks, plural forms), the "Predict" label, reveal summaries, code comments in RU
code blocks, several mistranslations in tensor, fusion, profiling, async, attention and backend,
and every RU counterpart of the fixes above.

### Run notes

runs/2026-12-12/README.md gained a note: `/w/...` paths in the racecheck record are container
paths; `clock_mhz` is the rated boost clock while nvidia-smi lists a 2100 MHz maximum, which is why
cuBLAS SGEMM and the FP32-accumulate tensor GEMM exceed the vendor peaks; racecheck prints four
reports because of `--print-limit 4`.

## Open items (not fixed)

- 15 of 20 chapter Predicts have answer B. Answers are correct, but the pattern is guessable;
  reordering options is a design change left to the authors.
- README.md and site-src/build.py contain the GitHub account name in the repository URL. It is the
  site's own address, not a personal attribution, but it is a user name.
- RU terminology: "плитка" (tensor, backend) vs "тайл" (matmul, attention); "ТФЛОП" vs "Тфлоп";
  two Russian names for FMA.
- RU code blocks have Russian comments. AUTHORING.md requires English code and identifiers; the
  rule "English in everything that reaches a repository" may require English comments there too.
- Unlinked references to a "first series" of materials (attention, backend) and "second part of a
  pair" (index) point outside the site.
- reduction: prose mentions `tl.sum` along axis 1 while the snippet uses axis 0.
- exercises: the key of exercise 1 does not list m = 2, 8 and 32.
- exercises: the axis label `FLOP/B` stays Latin in RU.
- Unused strings with wrong RU plurals: async `st`, backend `ptxN`/`sassN`.
- The tensor model groups 8 products per step; published measurements suggest smaller groups on
  Volta and Turing. The model is labelled as a model, but its middle curve may overstate FP16-sum
  accuracy.
