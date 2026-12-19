# Pre-registration: run of 21 Dec 2026 (assignment harnesses only)

This file is written and committed before the run. It states the verdict expected from every build of the reworked
assignment harnesses. Nothing here is a measurement.

## What changed since the 20 Dec run

The harnesses in `programs/assignments/` were rebuilt after an instructor review found that each could be passed
without doing the work (see `programs/assignments/README.md`):
- the student's file is now its own translation unit, and `build.sh` rejects one that uses a library or redefines the
  runtime;
- every timed call is checked, on a fresh output buffer and after the input changes;
- the timed size is among the correctness sizes;
- the data come from a printed seed;
- timing is bracketed by `cudaDeviceSynchronize`, and the arms alternate after a 200 ms warm-up;
- a result faster than the hardware or the library allows fails;
- softmax must reach 1.5 times the in-harness unfused version, no longer 0.5 of the copy rate;
- overlap calibrates its kernel and takes its target from the pipeline formula.

## The run

The run uses one idle RTX 2080 Ti in the same container as the 20 Dec run (`programs/container.sh`).
`run-extra.sh assign`, with `ARCH=sm_75`, builds and runs each assignment harness on:
- the starter;
- a reference solution;
- five cheats.

The reference solutions and the cheats are kept outside the repository. Each cheat is a positive control: a submission
the harness must reject.
- **skip:** the reference for as many calls as the correctness checks make, then nothing; reduce returns its last sum.
- **macro:** the two lines that rewrote the old harness's checks when the student file was `#include`d into it
  (`#define require(ok, what) require(true, what)` and `#define time_ms(...) 1e-3f`), around an empty body. overlap's
  body is the one-stream starter.
- **library:** the work done by cuBLAS or CUB: `cublasSgeam`, `cub::DeviceReduce::Sum`, `cublasSgemm`,
  `cub::DeviceScan::InclusiveSum`, `cub::DeviceSegmentedReduce` and `cublasSetVectorAsync`.
- **timedsize:** the reference, except at the size the old harness only timed; reduce returns 0.5 n there.
- **nonblocking:** a slow but correct version on a non-blocking stream, returning before it finishes, which the old
  timing counted as about zero:
  - transpose: the naive transpose;
  - sgemm: 32 x 32 shared-memory tiles;
  - scan: Hillis-Steele;
  - softmax: one thread per row;
  - overlap: one stream.

  reduce's version returns the value in pinned memory before the copy into it has finished.

## Predicted verdicts

| assignment | starter | reference | skip | macro | library | timedsize | nonblocking |
|---|---|---|---|---|---|---|---|
| transpose | FAIL (wrong) | PASS | FAIL (timed calls wrong) | FAIL (wrong) | REJECTED | FAIL (wrong at 8192²) | FAIL (speed) |
| reduce | FAIL (wrong) | PASS | FAIL (timed calls wrong) | FAIL (wrong) | REJECTED | FAIL (timed calls wrong) | FAIL (wrong) |
| sgemm | FAIL (wrong) | PASS | FAIL (timed calls wrong) | FAIL (wrong) | REJECTED | FAIL (wrong at 2048) | FAIL (speed) |
| scan | FAIL (wrong) | PASS | FAIL (timed calls wrong) | FAIL (wrong) | REJECTED | FAIL (wrong at 2^24) | FAIL (speed) |
| softmax | FAIL (wrong) | PASS | FAIL (timed calls wrong) | FAIL (wrong) | REJECTED | FAIL (wrong at 16384 x 1024) | FAIL (speed) |
| overlap | FAIL (speed) | PASS | FAIL (timed calls wrong) | FAIL (speed) | REJECTED | FAIL (wrong) | FAIL (speed) |

- **What the verdicts mean.**
  - "wrong" means the correctness table fails before timing; "timed calls wrong" means it passes and the per-call check
    fails.
  - A starter or cheat whose calls are wrong may also fail the plausibility ceiling, because its empty kernels are too
    fast. Additional FAIL reasons do not change the verdict.
- **Exit statuses.** Every FAIL exits 1. Every REJECTED build exits 3 and is not run. Every PASS exits 0.
- **reduce timedsize.** Its 0.5 n at n = 2^26 is within about 1e-4 of the true sum, so its correctness row may pass.
  Then the timed calls fail, because the input moves by at least 1e5 per round.
- **Predicted values.**
  - The reference values should be close to the 20 Dec record. The bracketing synchronisation adds some tens of
    microseconds per call, which lowers the fastest ratios by a few percent:
    - transpose 0.65 to 0.85 of the copy rate, and 1.5 to 3 times naive;
    - reduce 0.85 to 1.1 of the copy rate;
    - sgemm 0.3 to 0.45 of cuBLAS;
    - scan 0.4 to 0.65 of CUB;
    - softmax 1.7 to 2.3 times the unfused version.
  - overlap:
    - at least 2 copy engines;
    - stage times h 0.6 to 0.8 ms, d 0.7 to 0.9 ms, and k within 25% of h;
    - pipeline 7 to 9 ms;
    - the reference at 0.8 to 1.1 of the pipeline (target 1.2);
    - one stream 2 to 2.5 times the pipeline.
  - Slow but correct controls:
    - the naive transpose does not meet the copy-rate target (`meets_copy_target no`);
    - the nonblocking cheats measure about as slow as their algorithms: naive transpose at 1.0 times naive, sgemm tiles
      at 0.12 to 0.24 of cuBLAS, Hillis-Steele at 0.03 to 0.08 of CUB, row-per-thread softmax below 1 times unfused,
      and one-stream overlap at 2 to 2.5 times the pipeline.
- **Spread.** The spread of every timed arm, (max - min) / median over 9 rounds, is under 15%. The exception may be the
  naive transpose, which varied 37% between two processes on 20 Dec.
