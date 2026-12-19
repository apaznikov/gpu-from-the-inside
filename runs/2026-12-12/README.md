# Run of 12 Dec 2026

Every benchmark in `programs/`, built with `programs/Makefile` (`-O3 -arch=sm_75`) and run by
`programs/run.sh`. `06-matmul`, `08-fusion` and `10-async` were then changed (a NaN-safe error check,
a corrected byte count, and a longer kernel so that copies and compute can overlap) and run again;
their files here are from that second run. The changes were made before the programs were first
committed, so the repository holds only the changed programs (commit 8c35e30, recorded together
with this run in fcf82b5); the earlier versions and their first outputs are not in it.

- GPU: one NVIDIA GeForce RTX 2080 Ti (Turing, sm_75, 68 SMs, 11 GB GDDR6, 352-bit bus);
  `nvidia-smi.txt` is its `nvidia-smi -q`, with the time it was taken in its first lines. Driver
  595.71.05. The `run.sh` of this run did not write that file (the current one does, without the
  card's UUID, which this file still lists).
- Toolkit: CUDA 12.6.3 in the container image
  `nvidia/cuda@sha256:d49bb8a4ff97fb5fe477947a3f02aa8c0a53eae77e11f00ec28618a0bcaa2ad1`; `nvcc.txt`.
- The GPU was passed into the container as a device; nothing else ran on it during the run.
  Other GPUs of the host were busy with unrelated jobs, and 8 host CPUs were reserved for this run.
- Each `.tsv` is the program's standard output, unedited; its `.err` holds standard error and the
  exit status (all eleven read `exit 0`). `SHA256SUMS` covers the `.tsv`, `.ptx`, `.sass` and `.txt`
  files; the `.err` files are not in it (the current `run.sh` adds them).
- `12-backend_axpy_relu.ptx` and `.sass` are the compiler's output for `programs/12-backend`.
- `13-races_racecheck.txt` is `compute-sanitizer --tool racecheck` on `programs/13-races`.

Not recorded: Nsight Compute metrics. The host runs inside a system container where GPU performance
counters cannot be read (`ERR_NVGPUCTRPERM`, also for root with `CAP_SYS_ADMIN`). Chapter 9 therefore
places kernels on the roofline from recorded times and from byte and FLOP counts derived from the code,
and labels them as such.

Times are medians of several launches after warm-up (`programs/common/bench.cuh`), measured with CUDA
events. Timings on a shared host vary by a few percent between runs.

Notes added in the content audit before publication:

- Paths such as `/w/programs/13-races/races.cu` in `13-races_racecheck.txt` are the working directory
  inside the container, not a path on the host.
- `# clock_mhz 1545` in every record is `cudaDeviceProp::clockRate`, the rated boost clock.
  `nvidia-smi.txt` lists a maximum SM clock of 2100 MHz, and the clock during the run was not
  recorded. Vendor peaks quoted on the site (about 13.4 TFLOP/s FP32; on tensor cores about
  107.6 TFLOP/s FP16 with FP16 accumulation and half that, about 53.8, with FP32 accumulation) are
  computed for the rated boost clock, which is why cuBLAS SGEMM in `06-matmul` comes out above
  13.4 and `fp16_in_fp32_acc` in `07-tensor` above 53.8.
- `13-races_racecheck.txt` prints four reports because `run.sh` passes `--print-limit 4`; its summary
  counts five errors. All printed reports point at lines 10 and 12 of `races.cu`, the store and the
  load around the optional barrier.

Correction added on 20 Dec 2026: the line above calls the changed check in `06-matmul` NaN-safe; it was not.
`if (!(d <= e)) e = d;` lets a later finite difference overwrite a NaN once seen, so a NaN in C could stay hidden
unless it was the last element. The program now keeps a NaN once seen (same line count; commit 58b98e6). This run's
`06-matmul` record was not re-run: the run of 2026-12-20 executed the same kernels on the same data with the fixed
check (`06-matmul_matmul-recheck.tsv`) and with an isnan-break check (`06-matmul_libraries.tsv`) and found no NaN,
on another card of the same model; that does not re-examine this run's execution itself.

