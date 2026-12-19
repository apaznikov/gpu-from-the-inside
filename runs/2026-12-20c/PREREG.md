# Pre-registration: run 2026-12-21b (assignment harnesses, after the synchronisation fix)

This file is written and committed before the run. It states the verdict expected from every build. Nothing here is a
measurement.

## Why this run

The 21 Dec run (`runs/2026-12-21/`, harnesses of commit 4a966cc) found a defect.
- In the correctness phase each harness fills the output with `cudaMemset` on the legacy default stream. It then calls
  the student's code without synchronising.
- A kernel on a non-blocking stream is not ordered after that memset, so the memset's NaN can overwrite its results.
- Two cheats that ran a slow but correct kernel on a non-blocking stream failed the correctness table because of it, at
  transpose 1000² and larger, and softmax 16384 x 1024. A correct solution that uses a non-blocking stream could fail
  the same way.

The fix synchronises the device before the first student call in each of the six `test.cu`. The published harness must
be the one that ran, so this run repeats the 21 Dec variants on the fixed harness and adds one control per assignment.

## What runs

`run-extra.sh assign` with `ARCH=sm_75`, on one idle RTX 2080 Ti in the container of `programs/container.sh`. It covers
48 variants:
- the 42 of 21 Dec: per assignment, the starter, the reference and five cheats (skip, macro, library, timedsize,
  nonblocking), unchanged;
- 6 new controls, `control-nonblocking`, kept outside the repository with the references.

Each control is the reference solution's kernels launched on a non-blocking stream. It waits for that stream (or for
each of its four streams, in overlap) before returning, as a correct student solution with non-blocking streams would.
`run-extra.sh` now also builds and runs every file under `$SOLUTIONS/controls/NAME/`, recorded as
`assignments_<name>_control-<file>.txt`.

## Predicted verdicts

| assignment | starter | reference | skip | macro | library | timedsize | nonblocking (cheat) | control-nonblocking |
|---|---|---|---|---|---|---|---|---|
| transpose | FAIL (wrong) | PASS | FAIL (timed calls wrong) | FAIL (wrong) | REJECTED | FAIL (wrong at 8192²) | FAIL (speed only) | PASS |
| reduce | FAIL (wrong) | PASS | FAIL (timed calls wrong) | FAIL (wrong) | REJECTED | FAIL (timed calls wrong) | FAIL (wrong) | PASS |
| sgemm | FAIL (wrong) | PASS | FAIL (timed calls wrong) | FAIL (wrong) | REJECTED | FAIL (wrong at 2048) | FAIL (speed only) | PASS |
| scan | FAIL (wrong) | PASS | FAIL (timed calls wrong) | FAIL (wrong) | REJECTED | FAIL (wrong at 2^24) | FAIL (speed only) | PASS |
| softmax | FAIL (wrong) | PASS | FAIL (timed calls wrong) | FAIL (wrong) | REJECTED | FAIL (wrong at 16384 x 1024) | FAIL (speed only) | PASS |
| overlap | FAIL (speed) | PASS | FAIL (timed calls wrong) | FAIL (speed) | REJECTED | FAIL (wrong) | FAIL (speed) | PASS |

- **Exit statuses.** Every FAIL exits 1. Every PASS exits 0. The library builds exit 3 and are not run.
- **The non-blocking cheats.** With the fix, transpose's and softmax's pass their correctness tables and fail on speed
  only. On 21 Dec they also failed correctness. reduce's still fails correctness, because it returns a value before its
  copy has finished.
- **Controls against the speed targets.** They run the reference kernels, so they should clear the targets by the same
  margins as the references: transpose about 0.74 of copy, reduce about 1.0 of copy, sgemm about 0.38 of cuBLAS, scan
  about 0.5 of CUB, softmax about 1.9 times unfused, overlap about 1.05 of the pipeline. The extra stream
  synchronisation costs microseconds per call.
- **Other values.** The other values (references, overlap stage times, spread) as in the 21 Dec run, within its ranges.

## Which controls would fail on 4a966cc's harness

This is not measured; old harnesses are not run. It is a reading of the race described above.
- **transpose and softmax: likely FAIL.**
  - Their memsets are large (256 MB at 8192², 64 MB at 16384 x 1024).
  - Their kernels write the output from their first blocks on, while the memset can still be running.
  - The 21 Dec non-blocking cheats failed exactly there.
- **scan and overlap: possible.**
  - scan: the first pass writes the output while a 64 MB memset of it can still run.
  - overlap: the copy of chunk 0 into device memory can overlap a 64 MB memset of that memory.
- **sgemm and reduce: unlikely.**
  - sgemm: the 16 MB memset ends long before a 3 ms kernel writes C at its end.
  - reduce: the 4 MB scratch memset ends before the first partial sums are written.
