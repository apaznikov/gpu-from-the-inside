# Pre-registration: run of 20 Dec 2026

This file is written and committed before any of the programs below has run on a GPU. It
states, per program, what the run should show and why, so the README of the run can mark
each result AS PREDICTED or DIFFERENT. Nothing here is a measurement.

Recording setup (planned): the same GPU model as the 12 Dec run, a GeForce RTX 2080 Ti
(Turing, sm_75, 68 SMs, 352-bit GDDR6, PCIe 3.0 x16), driver 595.71.05, CUDA 12.6.3 in the
container image of that run, NCCL 2.23.4 from that image (NVIDIA's package), CUTLASS v3.5.1
headers. Single-GPU programs on one idle card, multi-GPU programs on idle cards of an
8-GPU host where `nvidia-smi topo -m` shows GPUs 0-3 under one PCIe switch, 4-7 under
another (PIX inside a group, NODE across), and no NVLink. How the GPUs reach the container
is in `programs/container.sh`.

Reference numbers the predictions lean on, all from `runs/2026-12-12/`:
device-to-device copy 526 GB/s (bytes read plus written, `05-reduction_reduce.tsv`), the
best chapter-5 reduction reads at 568 GB/s, pinned host-to-device 12.15 GB/s and
device-to-host 10.46 GB/s, pageable host-to-device 5.03 GB/s (`10-async_streams.tsv`),
SGEMM at n = 2048: cuBLAS 14614, register tiles 5541, shared-memory tiles 2141, coalesced
1187, naive 243 GFLOP/s (`06-matmul_matmul.tsv`). Vendor figures: 616 GB/s peak memory
bandwidth, 5.5 MB L2, at most 16 resident blocks and 1024 threads (32 warps) per SM,
65536 registers per SM.

Every program checks its results against a CPU computation and exits 3 if one is wrong, so
every `.err` is predicted to end in `exit 0` and every `check` column to read `ok`, except
where stated below.

## 05-reduction/occupancy

- `occupancy` table: 1.000 for every kernel at every block size from 64 to 1024. The kernels
  use 1 KiB of static shared memory and few registers (predicted under 32 per thread), so the
  limit is threads per SM: 16 blocks of 64, 8 of 128, ..., 1 of 1024 all make 32 warps.
  `suggested_block` 1024 or any size that reaches full occupancy. Occupancy therefore does
  not separate the chapter's kernels; their 2x spread in the chapter-5 record comes from
  instructions and memory access.
- `single_kernel`: the two-launch r8 and the cooperative one-launch version with
  `grid.sync()` within 5% of each other, both 0.22 to 0.30 ms on 128 MiB (450 to 600 GB/s).
  The second launch costs a few microseconds, and so does a grid-wide barrier, against
  about 240 microseconds of reading. Grid: 68 SMs x the blocks per SM the occupancy API
  allows (predicted 4 at 256 threads, so 272 blocks).

## 06-matmul/libraries (n = 2048 and 4096)

- n = 2048, the chapter's kernels within 10% of their 12 Dec GFLOP/s (same code, same GPU
  model).
- cuBLASLt within 5% of cuBLAS SGEMM at both sizes (FP32 compute on CUDA cores; Turing has
  no TF32, and both libraries draw on the same kernels).
- CUTLASS default SIMT SGEMM (128 x 128 x 8 thread-block tile, 2 stages): 60 to 90% of
  cuBLAS, well above the chapter's register tiles.
- Ordering at both sizes: cuBLAS ~ cuBLASLt > CUTLASS > register_tiles > smem_tiles >
  coalesced > naive.
- n = 4096 against 2048: the three libraries and register_tiles within 15% of their
  2048 GFLOP/s (compute-bound, eight times the work). naive may fall further at 4096,
  where its strided accesses reuse less of the cache.
- `max_rel_err` (against cuBLAS) at most 1e-5 for every kernel; not necessarily zero,
  since the summation order differs.

## 10-async/unified (saxpy, 2^26 floats: 512 MiB in, 256 MiB back)

- `explicit_pinned_copies`: total 65 to 80 ms: 512 MiB host-to-device at about 12 GB/s
  (about 44 ms), 256 MiB back at about 10.5 GB/s (about 26 ms), kernel about 1.5 ms
  (805 MB at the copy rate).
- `managed_prefetch`: total within 1.3x of explicit (the prefetches move the same bytes over
  the same link in large blocks); kernel time about the same as explicit.
- `managed_fault`: the slowest. Its kernel time includes the on-demand migration of
  512 MiB by page faults, predicted 2 to 6 GB/s, so 80 to 250 ms of kernel against about
  1.5 ms when the data is resident; total at least 2x explicit.
- `managed_gpu_first_touch`: no migration in, so its saxpy kernel time is close to
  explicit's (within 2x); its total is dominated by the CPU reading y, 256 MiB migrated back
  by faults.
- Ordering of kernel_ms: explicit ~ prefetch ~ gpu_first_touch << fault.

## 13-races/oob

- Without a tool (`13-races_oob.tsv`): `wrong_elements` 0 and `exit 0`. The one stray store
  lands inside the allocation's unused tail, so nothing visible goes wrong.
- `compute-sanitizer --tool memcheck` (`13-races_memcheck.txt`): one error, "Invalid
  __global__ write of size 4 bytes" at `oob.cu:10` in `scale`, by thread (232,0,0) of block
  (3,0,0) (i = 3 * 256 + 232 = 1000 = n), at an address 0 bytes past the end of a
  4000-byte allocation. Not certain: whether the program then sees an error from the next
  CUDA call (memcheck may stop the kernel, which would make the program exit 2). Either way
  the file ends with the exit status, and the build only checks `.err` files.

## 14-patterns/scan (inclusive sum; GB/s counts 2 n x element size)

- CUB at 2^26: 350 to 530 GB/s (close to the copy rate: a single pass with decoupled
  look-back reads and writes each element once). At 2^16 all three are launch-bound,
  tens of GB/s or less.
- block_scan (tile scan, recursive scan of the totals, add pass): reads and writes the
  data twice, so about half of CUB at 2^24 and above: 150 to 300 GB/s; CUB faster by 1.5x
  to 3x.
- Hillis-Steele: log2 n passes of at least one read and one write each, so effective GB/s
  about copy rate / (log2 n x 1 to 1.5): 12 to 25 GB/s at 2^26; CUB faster by 15x to 40x
  at 2^26.
- int32 and float within 15% of each other for every variant; int32 errors 0, float
  relative errors at most 1e-5.

## 14-patterns/histogram (GB/s counts the input bytes)

- uniform: CUB and shared_private 100 to 450 GB/s; global_atomics 10 to 80 GB/s;
  privatisation at least 3x faster than global atomics.
- skewed (half the bytes in bin 0, a quarter in bin 1, ...): every variant slower than on
  uniform data, global atomics the most (several lanes of a warp update the same counter);
  privatisation still at least 3x faster than global atomics.
- single (every byte the same, one hot counter): global_atomics the slowest of the whole
  table, 0.5 to 20 GB/s (all updates serialise at one L2 address); shared_private at least
  5x faster than global_atomics (68 SMs each count into their own copy, then add 256
  counters); CUB in the same range as shared_private. This is the number chapter 13 says
  was not measured.
- Larger n raises GB/s of the hand-written kernels only slightly (they are not
  launch-bound at 2^24 bytes).

## 14-patterns/stencil (4096 x 4096, one sweep)

- Roofline model: 8 bytes and 4 FLOPs per point, intensity 0.5 FLOP/byte, far below the
  ridge point (about 13.4 TFLOP/s / 616 GB/s, about 22 FLOP/byte): memory-bound. Ideal
  sweep = 134 MB at the copy rate, about 0.26 ms.
- shared_tile_halo: 0.27 to 0.40 ms (340 to 500 GB/s in the 8-byte model).
- naive_global: within 0.8x to 1.5x of the tiled time. On Turing the L1 and L2 caches serve
  most of the neighbour reads, so the explicit tile gains little; the 24-byte no-reuse
  count would put naive near 1 ms, and it will not be that slow.
- GFLOP/s 165 to 250 for both (67 MFLOP per sweep), under 2% of the FP32 peak. max_err 0 (the same float
  expression, in the same order, on both sides).

## 14-patterns/spmv (2^20 rows; GB/s in the minimal-bytes model)

- uniform (4 to 12 nonzeros per row, about 8.4 M nonzeros, about 80 MB): cuSPARSE 200 to
  450 GB/s; scalar 100 to 350 GB/s (rows are short and consecutive, so a warp's loads
  share cache lines); vector 0.5x to 1.2x scalar (three quarters of each warp idle on
  8-element rows). x (4 MiB) fits in L2, so the random gathers mostly hit L2.
- powerlaw (Pareto, mean about 8.5 nonzeros, about 27 000 rows over 32, a few dozen over
  10 000, the longest capped at 65 536): scalar at least 3x slower than vector (a warp
  waits for its longest row, and the longest rows run on one thread); cuSPARSE within 2x
  of the faster hand-written kernel or better.
- Ordering: uniform: cuSPARSE >= scalar >= vector (roughly); powerlaw: cuSPARSE ~ vector
  >> scalar.

## 14-patterns/thrust

- thrust::sort of 2^24 uint32 keys (radix sort; temporary storage allocated per call,
  inside the time): 1 to 3 Gkeys/s.
- reduce: the chapter-5 one-pass kernels at 520 to 590 GB/s (their 12 Dec values were 568
  and 546). Two passes within 5% of one pass. thrust::reduce, which also allocates and
  returns the sum to the host, 0.7x to 1.0x of the best chapter-5 kernel.

## 15-multigpu/p2p

- `can_access_peer`: 0 for every pair. As far as we know NVIDIA's driver does not enable
  peer access over PCIe for GeForce cards, and these have no NVLink bridge. If so, every `peer_access on` row reads
  `not_supported`.
- Peer access off: the driver stages the copy through host memory, so PIX and NODE pairs
  alike at 4 to 10 GB/s from 64 MiB up, below the pinned host-to-device rate; 1 MiB copies
  1 to 5 GB/s (fixed costs).
- If, against the prediction, a pair reports 1: on rows 8 to 13 GB/s for PIX pairs, NODE
  pairs no faster than PIX.
- `host_to_device`: 11 to 13 GB/s for every GPU (PCIe 3.0 x16; 12.15 in the 12 Dec run).

## 15-multigpu/allreduce (busbw = algbw x 2(n-1)/n)

- Without peer access NCCL moves data through host memory (its SHM transport, or P2P
  through host buffers); the NCCL INFO log names the transport.
- Large buffers (256 MiB to 1 GiB): busbw 2pix 3 to 8 GB/s; 2node at least as high as 2pix
  and up to 2x higher (two GPUs under one switch share its uplink to the host; under two
  switches they do not); 4 (one switch) 2 to 6 GB/s; 8 (two switches) 2 to 7 GB/s. All
  below the 12 GB/s of one PCIe 3.0 x16 link.
- Small buffers (8 to 64 KiB): latency-bound, algbw under 1 GB/s.
- host_staged (2 GPUs): at large buffers slower than NCCL on the same pair, by 1.2x to
  2.5x (its device-to-host and host-to-device halves run one after the other, NCCL
  pipelines them); at small buffers within 3x of NCCL either way.
- `check` ok everywhere (integer-valued floats, exact sums).

## assignments (starter must FAIL, reference must PASS)

The harness of each assignment is run twice: on the starter as shipped (the positive
control: the harness must reject it) and on a reference solution kept outside the
repository.

| assignment | starter | why it fails | reference | predicted reference value (target) |
|---|---|---|---|---|
| transpose | FAIL | kernel writes nothing (NaN left in place) | PASS | 0.75 to 0.95 of copy (0.6) |
| reduce | FAIL | returns 0 | PASS | 0.9 to 1.1 of copy (0.7) |
| sgemm | FAIL | kernel writes nothing | PASS | 0.33 to 0.42 of cuBLAS (0.25) |
| scan | FAIL | writes nothing (-1 left in place) | PASS | 0.35 to 0.7 of CUB (0.3) |
| softmax | FAIL | kernel writes nothing | PASS | 0.6 to 0.95 of copy (0.5); the unfused three-kernel version 0.25 to 0.5 |
| overlap | FAIL | correct, but one stream: about 1.00 of the one-stream time | PASS | 0.5 to 0.65 of the one-stream time (0.75); 12 Dec: 4 streams took 9.6 ms against 18.1 ms |

Exit status: 1 for every starter, 0 for every reference. If a reference misses its target,
that is recorded as DIFFERENT, the target is not moved to fit.

## Recheck of the 12-12 matmul record (added before the run)

`06-matmul/matmul.cu` line 90 kept the largest error with `if (!(d <= e)) e = d;`, which lets a later finite
difference overwrite a NaN. The 12-12 README calls the check NaN-safe; it was not. The line now keeps a NaN once seen
(same line count; the pages quote other lines). This run executes `06-matmul/matmul` once more as
`06-matmul_matmul-recheck.tsv`. Prediction: every `max_err` is finite and equal in order of magnitude to the 12-12
record (no NaN was hidden); the 12-12 record stays the one the site shows.
