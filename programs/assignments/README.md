# Assignments

Six programming assignments for the course: transpose, reduce, sgemm, scan, softmax and overlap. Each is a folder with
three files:
- `NAME.cu`, the starter you edit, whose comment states the task;
- `NAME.h`, the function the harness calls (keep its signature);
- `test.cu`, the harness, which you do not edit.

## Build

You need an NVIDIA GPU and the CUDA toolkit, 12.0 or later (12.8 or later for Blackwell GPUs). `programs/common/` must
sit next to this folder, because the harness uses `../../common/bench.cuh`. If you copy `assignments/`, copy `common/`
with it.

```sh
make transpose          # builds transpose/test from transpose/transpose.cu
make                    # all six
```

`ARCH` defaults to `native`, the GPU of the machine that builds. To build for another GPU, set it, e.g.
`make ARCH=sm_86 transpose`. `nvidia-smi --query-gpu=compute_cap --format=csv` gives the number: 8.6 is `sm_86`.

`build.sh` compiles your file on its own, separately from the harness, and links the two together. It rejects the
build (exit 3), with a message saying why, when your file:
- uses a library: cuBLAS, cuSPARSE, cuFFT, cuRAND, cuSOLVER, NCCL, CUB, Thrust or CUTLASS;
- defines a symbol that belongs to the CUDA runtime, the C library or the harness;
- calls `_exit`, `quick_exit`, `dlopen`, `system` or similar (an ordinary `exit` runs the harness's exit handler, which
  prints FAIL).

Every `make` target rebuilds from scratch, so a binary is never reused for another file.

## Run

```sh
./transpose/test
```

The output is tables (tab-separated) and a last line `verdict PASS` or `verdict FAIL`. Each reason for a FAIL is
printed on standard error.

| exit | meaning |
|---|---|
| 0 | PASS |
| 1 | FAIL: a wrong result on some size or on some timed call, a missed target, a result implausibly faster than the hardware allows, or a program that ended before the harness finished |
| 2 | the harness could not run before your code was called (no GPU, out of memory) |

Treat any exit other than 0 as not passed. A build for the wrong `ARCH` fails at the first kernel with "no kernel image is available". A build rejected by `build.sh` exits 3, a file that does not compile
exits 4, and an unknown assignment or a harness that does not compile or link exits 5; there is then no binary to run.
Statuses 3 to 5 are `build.sh`'s: when `make` runs it, `make` reports "Error 3" (and so on) and exits 2 itself.

What the harness does:
- It draws its input from a seed, printed as `# seed`. Set `ASSIGN_SEED=<that number>` to repeat a run with the same
  data.
- It checks the result on several sizes, including the timed one, and prints only the error, never the expected values.
- It checks every timed call too. The output is filled with NaN (or -1) before the call (overlap refills its buffer with
  new input instead; the comment at the top of `common/harness.cuh` predates this note and is left as it ran). The input changes slightly
  before every round, and the result is compared with the harness's own reference computed on the same input.
- It brackets each timed call with `cudaDeviceSynchronize`, so work on any stream, including a non-blocking one, is
  counted.
- It times your code and its baselines in alternation, after a warm-up of at least 200 ms of your code (and every arm at least 3 times, for at most 500 rounds), and prints the
  median, minimum, maximum and spread of each.

| assignment | passes when (timed size) | baseline measured in the same process |
|---|---|---|
| transpose | at least 0.6 of the copy rate and 1.5 times the naive transpose (8192 x 8192) | copy, naive transpose |
| reduce | reads at 0.7 of the copy rate or faster (2^26 floats) | copy |
| sgemm | at least 0.25 of cuBLAS (n = 2048) | cuBLAS |
| scan | at least 0.3 of CUB's speed (2^24 int32) | CUB DeviceScan |
| softmax | at least 1.5 times the unfused three-kernel version (16384 x 1024) | copy, unfused version |
| overlap | at most 1.2 times the pipeline time h + k + d + (chunks - 1) max(h, k, d) (2^24 floats, 8 chunks) | one stream |

overlap measures the copy in (h), kernel (k) and copy out (d) of one chunk on your GPU first. It chooses the kernel's
iteration count so that k is about h, and prints the stage times and the number of copy engines. With one copy engine
it uses the one-engine form of the formula. When the target cannot separate overlap from one stream on a GPU, it says
so.

## For instructors

```sh
make solutions SOLUTIONS=DIR     # builds DIR/NAME/test from DIR/NAME/NAME.cu for every NAME
make grade NAME=scan SRC=submission/scan.cu OUT=submission/scan-test
```

The same commands build a student's submission. Each binary is written next to the file it was built from and rebuilt
every time.

The harness is a self-check, not proof against deliberate cheating. It runs in the same process as the student's code,
which can still misbehave in ways no check covers. For a grade, build each submission against a clean copy of this
folder, run it, and read the code. Before setting an assignment on a lab GPU, run the reference solutions there and check
that each clears its target with a margin.
