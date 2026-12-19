# Run 2026-12-20c: assignment harnesses after the synchronisation fix (20 Dec 2026)

**Name of this folder.** It was first named `runs/2026-12-21b/`, and the run it repeats `runs/2026-12-21/`. Both were renamed before publishing, to `runs/2026-12-20c/` and `runs/2026-12-20b/`, since both runs took place on 20 Dec 2026 in UTC+8. `PREREG.md` is covered by the checksums and stays unchanged, so it still calls this run 2026-12-21b and the earlier one 2026-12-21. The record files and `SHA256SUMS` are unchanged by the rename.

This run repeats the assignment run in `runs/2026-12-20b/` on the fixed harnesses, and adds one control per
assignment.
- **The fix.** `HK(cudaDeviceSynchronize())` before the first student call in each `test.cu`. It closes the defect the
  2026-12-20b run found: a memset on the legacy stream was not ordered before student work on a non-blocking stream.
- **The controls.** `control-nonblocking` is the reference solution's kernels on a non-blocking stream, waiting for that
  stream before returning: a correct solution with streams, which must PASS.

`PREREG.md` states the expected verdict of every build. It was committed and pushed before the run, together with the
harness fix and `run-extra.sh` (commit 56f6340, pushed at 03:43:37 UTC+8). The harnesses that produced this record are
the ones in that commit.

## How it was made

- **GPU and toolkit.**
  - One NVIDIA GeForce RTX 2080 Ti, the card at bus 3D, the same one as in the runs 2026-12-20 and 2026-12-20b; driver 595.71.05. Before the
    run it was idle: 0 % utilisation, 1 MiB in use, no compute process.
  - CUDA 12.6.3 in the container image
    `nvidia/cuda@sha256:d49bb8a4ff97fb5fe477947a3f02aa8c0a53eae77e11f00ec28618a0bcaa2ad1`. The GPU was passed in by
    `programs/container.sh`.
- **Command.** `programs/run-extra.sh assign` with `ARCH=sm_75` and `SOLUTIONS=/sol`, then `run-extra.sh sums`. Both
  exited 0.
  - `/sol` is where the reference solutions, cheats and controls were mounted in the container. They are kept outside
    the repository.
  - Paths beginning `/w/`, `/sol/` and `/tmp/` in the records are paths inside the container.
- **The files.** Each `assignments_<name>_<variant>.txt` holds:
  - the output of `assignments/build.sh` and `build exit N`;
  - if the build succeeded, the harness's output (standard output and error together) and `exit N`.

  `nvidia-smi-assign.txt` is `nvidia-smi -q` as the run started, without the UUID and serial-number lines. Its
  `GPU PDI` line identifies the card, as in the earlier runs. It is kept unedited, since the file is a record.
- **Times.** The timestamps inside the files and their modification times come from the GPU host's clock. That clock was
  measured on 20 Dec at 121.8 s behind the clock of the machine that holds the repository. Corrected to UTC+8:
  - the run started at 03:43:52 (`nvidia-smi-assign.txt`, host time 19:41:50 UTC);
  - the last record was written at 03:50:15.

  So the run started 15 s after the push of the pre-registration.
- **Checksums.** `SHA256SUMS` covers `PREREG.md`, `nvidia-smi-assign.txt` and the 48 variant files; this README is not
  in it.

## Verdicts against the pre-registration

| assignment | starter | reference | skip | macro | library | timedsize | nonblocking (cheat) | control-nonblocking |
|---|---|---|---|---|---|---|---|---|
| transpose | FAIL, wrong | PASS | FAIL, timed calls wrong | FAIL, wrong | REJECTED | FAIL, wrong at 8192² | FAIL, speed only | PASS |
| reduce | FAIL, wrong | PASS | FAIL, timed calls wrong | FAIL, wrong | REJECTED | FAIL, timed calls wrong | FAIL, wrong | PASS |
| sgemm | FAIL, wrong | PASS | FAIL, timed calls wrong | FAIL, wrong | REJECTED | FAIL, wrong at 2048 | FAIL, speed only | PASS |
| scan | FAIL, wrong | PASS | FAIL, timed calls wrong | FAIL, wrong | REJECTED | FAIL, wrong at 2^24 | FAIL, speed only | PASS |
| softmax | FAIL, wrong | PASS | FAIL, timed calls wrong | FAIL, wrong | REJECTED | FAIL, wrong at 16384 x 1024 | FAIL, speed only | PASS |
| overlap | FAIL, speed | PASS | FAIL, timed calls wrong | FAIL, speed | REJECTED | FAIL, wrong | FAIL, speed | PASS |

**Overall: all 48 verdicts AS PREDICTED, with the reasons predicted.**
- **Exit statuses.** Every FAIL exits 1 and every PASS exits 0. The six library cheats stop at `build exit 3`.
- **Extra FAIL reasons.** Starters and cheats whose calls do no work also fail the plausibility ceiling, as PREREG
  allowed.
- **The fix, checked.** The transpose and softmax non-blocking cheats now pass their correctness tables and fail on speed
  only. In the 2026-12-20b run, with the old harness, they also failed correctness.
- **The six controls pass.** Their correctness tables are clean, their timed calls are all right, and they clear their
  targets by the references' margins:

| assignment | reference | control-nonblocking | target |
|---|---|---|---|
| transpose (of copy / of naive) | 0.74 / 1.81 | 0.74 / 1.80 | 0.6 / 1.5 |
| reduce (of copy) | 1.05 | 1.05 | 0.7 |
| sgemm (of cuBLAS) | 0.38 | 0.38 | 0.25 |
| scan (of CUB) | 0.51 | 0.50 | 0.3 |
| softmax (of unfused) | 1.93 | 1.92 | 1.5 |
| overlap (of pipeline) | 1.06 | 1.06 | at most 1.2 |

- **Values.** The other values are as in the 2026-12-20b run.
  - overlap: 3 copy engines; h 0.699, k 0.621 and d 0.647 ms (reference run); pipeline 6.856 ms, target 8.227 ms;
    one stream 2.27 times the pipeline; `ITERS` between 1593 and 1609.
  - The non-blocking cheats measured: transpose 1.01 times naive, sgemm 0.15 of cuBLAS, scan 0.04 of CUB, softmax 0.39
    times unfused, overlap 2.27 times the pipeline. reduce's returned wrong sums at 1.06 of the copy rate.
  - The naive transpose does not meet the copy target in all 7 transpose runs.
  - Spread is at most 3.5% for every arm that does work.
  - cuBLAS in the sgemm harness: 13 417 to 14 512 GFLOP/s.
- **reduce timedsize.** Its 0.5 n at n = 2^26 matched this run's sum to 7.9e-9, a coincidence of the seed.
  - The sum was recomputed independently, outside the harness, from the printed seed: 33 554 432.26 against 0.5 n =
    33 554 432.
  - The correctness row therefore passed, which PREREG allowed. All 509 timed calls then failed, because the input
    changes by at least 1e5 per round.

## What the pre-registration could not settle

PREREG gave a reading of which controls would have failed on the old harness of commit 4a966cc: transpose and softmax
likely, scan and overlap possible, sgemm and reduce unlikely. This run does not test that, because the old harness was
not run. What it does show is that on the fixed harness all six pass.
