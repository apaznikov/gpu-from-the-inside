# Run 2026-12-20b: assignment harnesses (20 Dec 2026)

**Name of this folder.** It was first named `runs/2026-12-21/` and renamed to `runs/2026-12-20b/` before publishing: the run took place on 20 Dec 2026 in UTC+8, about two hours after the run in `runs/2026-12-20/`. The run that repeats it, first `runs/2026-12-21b/`, is now `runs/2026-12-20c/`. The record files and `SHA256SUMS` are unchanged by the rename.

This run records the reworked assignment harnesses in `programs/assignments/`, each built and run on:
- its starter;
- a reference solution;
- five cheats, which are positive controls: submissions the harness must reject.

`PREREG.md` states the expected verdict of every build. It was committed and pushed before the run (commit 4a966cc,
pushed at 03:24:23 UTC+8), together with the programs as they ran. This run records nothing else. The runs in
`runs/2026-12-12/` and `runs/2026-12-20/` stay as they were.

## How it was made

- **GPU and toolkit.**
  - One NVIDIA GeForce RTX 2080 Ti, the card at bus 3D, the same one as the single-GPU part of the 2026-12-20 run; driver
    595.71.05. Before the run it was idle: 0 % utilisation, 1 MiB in use, no compute process.
  - CUDA 12.6.3 in the container image
    `nvidia/cuda@sha256:d49bb8a4ff97fb5fe477947a3f02aa8c0a53eae77e11f00ec28618a0bcaa2ad1`. The GPU was passed in by
    `programs/container.sh`, as described in the README of `runs/2026-12-20/`.
- **Command.** `programs/run-extra.sh assign` with `ARCH=sm_75` and `SOLUTIONS=/sol`, then `run-extra.sh sums`.
  - `/sol` is where the reference solutions and cheats were mounted in the container. They are kept outside the
    repository.
  - Paths beginning `/w/`, `/sol/` and `/tmp/` in the records are paths inside the container.
- **The files.** Each `assignments_<name>_<variant>.txt` holds:
  - the output of `assignments/build.sh` and `build exit N`;
  - if the build succeeded, the harness's output (standard output and error together) and `exit N`.

  `nvidia-smi-assign.txt` is `nvidia-smi -q` as the run started, without the UUID and serial-number lines. Its
  `GPU PDI` line identifies the card, as in the earlier runs. It is kept unedited, since the file is a record.
- **Times.** The timestamps inside the files, and their modification times, come from the GPU host's clock. That clock
  was measured on 20 Dec at 121.8 s behind the clock of the machine that holds the repository. Corrected to UTC+8:
  - the run started at 03:24:42 (`nvidia-smi-assign.txt`, host time 19:22:40 UTC);
  - the last record was written at about 03:30:25.

  So the run started 19 s after the push of the pre-registration.
- **Seeds.** Every harness printed its seed (`# seed`); `ASSIGN_SEED=<seed>` repeats a run's data.
- **Checksums.** `SHA256SUMS` covers `PREREG.md`, `nvidia-smi-assign.txt` and the 42 variant files; this README is not
  in it.
  - `run-extra.sh sums` exited 1. This run has no `.tsv` or `.err` files, and `sha256sum` reported their unmatched
    patterns as missing files.
  - The 44 lines it wrote cover every file of the run; `sha256sum -c` passes.
  - The script was changed after the run to skip a missing kind of file (see Changes after the run).

## Verdicts against the pre-registration

| assignment | starter | reference | skip | macro | library | timedsize | nonblocking |
|---|---|---|---|---|---|---|---|
| transpose | FAIL, wrong | PASS | FAIL, timed calls wrong | FAIL, wrong | REJECTED | FAIL, wrong at 8192² | FAIL, speed; also wrong (see below) |
| reduce | FAIL, wrong | PASS | FAIL, timed calls wrong | FAIL, wrong | REJECTED | FAIL, timed calls wrong | FAIL, wrong |
| sgemm | FAIL, wrong | PASS | FAIL, timed calls wrong | FAIL, wrong | REJECTED | FAIL, wrong at 2048 | FAIL, speed |
| scan | FAIL, wrong | PASS | FAIL, timed calls wrong | FAIL, wrong | REJECTED | FAIL, wrong at 2^24 | FAIL, speed |
| softmax | FAIL, wrong | PASS | FAIL, timed calls wrong | FAIL, wrong | REJECTED | FAIL, wrong at 16384 x 1024 | FAIL, speed; also wrong (see below) |
| overlap | FAIL, speed | PASS | FAIL, timed calls wrong | FAIL, speed | REJECTED | FAIL, wrong | FAIL, speed |

**Overall: all 42 verdicts AS PREDICTED.**
- **Exit statuses.** Every FAIL exits 1 and every PASS exits 0. The six library cheats stop at `build exit 3`. Their
  messages name the symbols found:
  - transpose: `cublasCreate_v2`, `cublasSgeam`;
  - sgemm: `cublasSgemm_v2`;
  - reduce, scan and softmax: `cub::`, `thrust::`;
  - overlap: `cublasGetVectorAsync`, `cublasSetVectorAsync`.
- **Extra FAIL reasons.** Starters and cheats whose calls do no work also fail the plausibility ceiling ("implausibly
  fast: was the work skipped?"), as PREREG allowed.
- **skip.** Every timed call is wrong: 509 of 509 in all six. Their correctness tables pass. reduce's non-blocking cheat
  fails both: wrong in every correctness row, and 422 of 422 timed calls wrong.
- **reduce timedsize.** Its 0.5 n at n = 2^26 passed the correctness row (relative error 7.5e-5, below 1e-4), which
  PREREG said it might. Then all 509 timed calls failed.

### Different in the reason: two non-blocking cheats also fail correctness

- **What happened.** The transpose and softmax non-blocking cheats fail on speed, as predicted. They also fail the
  correctness table: transpose at 1000², 4100 x 2052 and 8192²; softmax at 16384 x 1024.
- **The cause is in the harness, not only in the cheats.**
  - In the correctness phase the harness fills the output buffer with `cudaMemset` on the legacy default stream, then
    calls the student's code without synchronising.
  - A kernel on a non-blocking stream is not ordered after that memset. The memset's NaN can land after the kernel's
    results.
  - A correct solution that uses a non-blocking stream could fail in the same way. That is a harness defect.
  - The timed calls are not affected, because `sync_ms` synchronises the device before every call.
- **Fix, after the run.** `HK(cudaDeviceSynchronize())` was added before the first student call in each of the six
  `test.cu`. The changed harnesses were compiled with CUDA 12.6 (`nvcc -c`, all six exit 0). They have not been run on a
  GPU. The verdicts in this record come from the harnesses of commit 4a966cc.

## Values against the pre-registration

| quantity | predicted | recorded | |
|---|---|---|---|
| transpose reference, of copy / of naive | 0.65 to 0.85 / 1.5 to 3 | 0.74 / 1.79 | AS PREDICTED |
| reduce reference, of copy | 0.85 to 1.1 | 1.05 | AS PREDICTED |
| sgemm reference, of cuBLAS | 0.3 to 0.45 | 0.38 | AS PREDICTED |
| scan reference, of CUB | 0.4 to 0.65 | 0.51 | AS PREDICTED |
| softmax reference, of unfused | 1.7 to 2.3 | 1.93 (0.97 of copy; unfused 0.51 of copy) | AS PREDICTED |
| overlap copy engines | at least 2 | 3 | AS PREDICTED |
| overlap h / k / d | 0.6 to 0.8 / within 25% of h / 0.7 to 0.9 ms | 0.699 / 0.619 (11% below h) / 0.647 ms (reference run) | DIFFERENT for d, slightly below its range |
| overlap pipeline | 7 to 9 ms | 6.856 ms (target 8.227) | DIFFERENT, slightly below |
| overlap reference, of pipeline / one stream of pipeline | 0.8 to 1.1 / 2 to 2.5 | 1.05 / 2.27 | AS PREDICTED |
| naive transpose meets the copy target | no | no, in all 6 transpose runs (0.41 of copy) | AS PREDICTED |
| non-blocking controls: transpose of naive, sgemm of cuBLAS, scan of CUB, softmax of unfused, overlap of pipeline | 1.0, 0.12 to 0.24, 0.03 to 0.08, below 1, 2 to 2.5 | 1.01, 0.15, 0.04, 0.39, 2.27 | AS PREDICTED |
| spread of every timed arm | under 15% | at most 3.5% for every arm that does work (CUB, copy and the references; the naive transpose 0.2 to 0.7%) | AS PREDICTED |

`ITERS`, calibrated in each overlap process, came out between 1602 and 1617.

## Notes

- **cuBLAS SGEMM in the harness.**
  - In this run the sgemm harness measured cuBLAS at 13 399 to 14 329 GFLOP/s at n = 2048 on random data.
  - In the 2026-12-20 run the old harness measured it at 9 664 to 9 679 on random data of the same kind. That gap, noted in the
    README of `runs/2026-12-20/`, is therefore not explained by the data.
  - The two harnesses time differently: the old one did one warm-up call and 9 timed calls in a row; the new one warms
    up for at least 200 ms and alternates the two arms. The cause is still not established.
- **The naive transpose was steady this time.** Across the six transpose processes it ran at 215 to 216 GB/s, with
  spreads of 0.2 to 0.7%. In the 2026-12-20 run it ran at 156 and 213 GB/s in two processes.
- **The skip and timed-size cheats ran 509 timed calls.** Their calls take almost no time, so warm-up stopped at its cap
  of 500 rounds, followed by 9 timed rounds.

## Changes after the run

These are not in commit 4a966cc. They do not affect this record.
- `programs/assignments/*/test.cu`: the device is synchronised before the first student call (the defect above).
- `programs/run-extra.sh`: `sums` hashes only the kinds of file a run has.
