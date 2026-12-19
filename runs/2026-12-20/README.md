# Run of 20 Dec 2026

This run records the programs added after the 12 Dec run:
- chapter 14 patterns (scan, histogram, stencil, SpMV, Thrust);
- chapter 15 multi-GPU (peer copies, all-reduce);
- unified memory (chapter 10);
- an out-of-bounds write under the memory checker (chapter 13);
- occupancy and a grid-synchronised reduction (chapter 5);
- matrix-multiply libraries (chapter 6);
- the assignment harnesses.

It also runs `06-matmul/matmul` once more, as a recheck of the 12 Dec record. The 12 Dec run stays the record for chapters
1 to 13. This run adds files beside it and replaces none of them.

`PREREG.md` states, per program, what the run should show. It was committed and pushed before anything here ran (commit
58b98e6, 01:13:09 UTC+8, pushed 01:13:11; see Times below). That commit also holds the programs as they ran, except two
lines of `run-extra.sh` (below). Its section on the matmul recheck was added before the run as well. The table at the end
compares each prediction with the result.

## How it was made

- **GPUs.** NVIDIA GeForce RTX 2080 Ti (Turing, sm_75, 68 SMs, 11 GB GDDR6, 352-bit bus), driver 595.71.05, on a host
  with eight of them. `15-multigpu_topo.txt` is `nvidia-smi topo -m` as the multi-GPU part started. GPUs 0 to 3 sit
  under one PCIe switch and 4 to 7 under another (PIX inside a group, NODE across), with no NVLink.
- **nvidia-smi snapshots.** `nvidia-smi-single.txt` and `nvidia-smi-multi.txt` are `nvidia-smi -q` as each part
  started, without the UUID and serial-number lines.
- **Times.**
  - The timestamps inside these files, and the files' modification times, come from the GPU host's clock, in UTC.
  - That clock was measured after the run against the clock of the machine that holds the repository: it is 121.8 s
    behind (three readings, round trip at most 0.8 s).
  - Corrected to UTC+8, the single-GPU part ran from 01:14:21 (`nvidia-smi-single.txt`, host 17:12:19 UTC) to 01:15:07.
    The multi-GPU part ran from 01:15:33 (`nvidia-smi-multi.txt`, host 17:13:31) to 01:16:38. `SHA256SUMS` was
    written at 01:17:03, all on 20 Dec.
  - So the run started after commit 58b98e6 (01:13:09) and its push (01:13:11). The uncorrected host times (01:12 to
    01:15) would have put the start before the commit.
- **Toolkit and libraries.**
  - CUDA 12.6.3 in the container image
    `nvidia/cuda@sha256:d49bb8a4ff97fb5fe477947a3f02aa8c0a53eae77e11f00ec28618a0bcaa2ad1`, the image of the 12 Dec
    run; `nvcc-extra.txt` is its `nvcc --version`.
  - The libraries come with that image: cuBLAS and cuBLASLt 12.6.4.1, cuSPARSE 12.5.4.2, CUB and Thrust, and
    compute-sanitizer 12.6.77.
  - NCCL is 2.23.4, from NVIDIA's package repository, as installed in the image (`# nccl 22304` in each all-reduce
    record).
  - CUTLASS is v3.5.1, its `include/` folder from the release archive on GitHub, header-only.
- **Build.** `programs/Makefile` target `extra` (`-O3 -std=c++17 -arch=sm_75 -lineinfo`), built in the container with no
  GPU and no network.
  - `06-matmul/matmul` is not in `extra`. For the recheck it was rebuilt by the generic rule of the same Makefile
    (`make 06-matmul/matmul`, same flags, `-lcublas`), in the same container command that built `extra`. This was after
    the host's copy of `programs/` had been synchronised with the fixed source.
  - The same command printed line 90 of the host's copy, which read the fixed check
    (`if (e == e && !(d <= e)) e = d;`).
  - That build log was deleted with the host's work folder when the run ended. The evidence is therefore the session
    record of the agent that ran the build, not a file kept here.
- **How the GPUs reach the container.** The host's Docker has no NVIDIA runtime, so `programs/container.sh` does it by
  hand:
  - it passes each chosen GPU as a device (`--device /dev/nvidiaN`), plus `/dev/nvidiactl`, `/dev/nvidia-uvm` and
    `/dev/nvidia-uvm-tools`;
  - it mounts the host driver's `libcuda`, `libnvidia-ptxjitcompiler`, `libnvidia-ml` and `libcudadebugger`
    (version 595.71.05) read-only under their `.so.1` names in `/usr/lib/x86_64-linux-gnu`, and the host's
    `nvidia-smi` as `/usr/local/bin/nvidia-smi`;
  - it uses the options `--cpus=8 --hostname gpu --shm-size=2g`. The host name `gpu` is the container's own, so NCCL's
    log names no machine.
  - The repository is mounted at `/w`: paths such as `/w/programs/13-races/oob.cu` in `13-races_memcheck.txt` are paths
    inside the container. `172.17.0.2` in the NCCL log is the container's address on Docker's default bridge network.
- **Order of the run.** `programs/run-extra.sh single` ran with GPU 0 in the container, then `run-extra.sh multi` with
  all eight, then `run-extra.sh sums`.
  - Before each part, every GPU it used was checked idle: 0 % utilisation, 1 MiB in use, no compute process.
  - Nothing else ran on these GPUs during the run.
- **Change to `run-extra.sh` after commit 58b98e6.** It gained two lines after that commit: a comment and the matmul
  recheck that the pre-registration added. The run used the script with those lines.
- **One process per number.** Every number here comes from a single process; there were no repeats.
  - Where two processes measured the same thing, they differed:
    - device-to-device copy 527.6 to 543.4 GB/s across the harnesses (3%);
    - the overlap harness's one-stream baseline 14.9 and 16.6 ms (11%);
    - the naive transpose in the transpose harness 156 and 213 GB/s (37%).
  - Verdicts that fall within about 10% of a predicted bound are marked "near the bound" in the table. A rerun could
    move them to the other side.
- **What the files hold.**
  - Each `.tsv` is a program's standard output, unedited; its `.err` holds standard error and the exit status. All
    fifteen read `exit 0`.
  - The memory checker's report and the assignment harnesses go to `.txt` files, standard output and error together,
    with the exit status as the last line. Their non-zero exits are expected:
    - memcheck stops the faulty program;
    - every starter must FAIL.
  - Each `assignments_<name>_reference.txt` is the same harness built with a reference solution. The solutions are kept
    outside the repository.
  - `15-multigpu_nccl-info-8.txt` is NCCL's own log (`NCCL_DEBUG=INFO`, `NCCL_DEBUG_SUBSYS=INIT,GRAPH`) of a short
    all-reduce on eight GPUs, up to 8 MiB.
  - **Card identity in the nvidia-smi files.** The `GPU PDI` lines in `nvidia-smi-single.txt` and
    `nvidia-smi-multi.txt` identify the physical cards, as the same line does in the 12 Dec `nvidia-smi.txt`.
    - The run script removes only the UUID and serial-number lines.
    - These files are records, so they are kept unedited.
    - They show that the single-GPU part ran on the card at bus 3D, while the 12 Dec run used the card at bus 3F.
- **Checksums.** `SHA256SUMS` covers `PREREG.md` and every `.tsv`, `.err` and `.txt`; this README is not in it.
- **Timing.** Times are medians of several launches after warm-up (`programs/common/bench.cuh`, or the loop written in
  the program), measured with CUDA events or, for the all-reduce and unified memory, with the host clock around a
  synchronisation.

Not recorded: GPU clocks during the run, and Nsight Compute metrics. The host runs inside a system container, where
performance counters cannot be read; see the 12 Dec README.

## Results against the pre-registration

| Program | Prediction (PREREG.md) | Result | Verdict |
|---|---|---|---|
| 05 occupancy | 1.000 at every block size, under 32 registers | 1.000 in all 35 rows; 10 to 16 registers | AS PREDICTED |
| 05 occupancy | two launches and `grid.sync()` within 5%, 0.22 to 0.30 ms, 272 blocks | 0.2661 and 0.2676 ms (0.6% apart), 272 blocks (4 per SM) | AS PREDICTED |
| 06 libraries | chapter kernels within 10% of 12 Dec at n = 2048 | 243 / 1185 / 2136 / 5515 against 243 / 1187 / 2141 / 5541 GFLOP/s | AS PREDICTED |
| 06 libraries | cuBLASLt within 5% of cuBLAS | +0.8% (2048), -0.9% (4096) | AS PREDICTED |
| 06 libraries | CUTLASS SIMT at 60 to 90% of cuBLAS | 99.4% (2048), 97.9% (4096) | DIFFERENT: faster than predicted, level with cuBLAS |
| 06 libraries | ordering cuBLAS ~ cuBLASLt > CUTLASS > register > smem > coalesced > naive | holds at both sizes; the three libraries within 1.4% of each other at 2048 and 2.1% at 4096 | AS PREDICTED |
| 06 libraries | at 4096, libraries and register tiles within 15% of 2048; naive may fall | libraries -9% to -11%, register tiles -0.4%; naive unchanged (243) | AS PREDICTED (naive did not fall) |
| 06 libraries | `max_rel_err` at most 1e-5, not necessarily 0 | 0 for every kernel at both sizes | AS PREDICTED (exactly 0, as in 12 Dec; see Notes: zero is not the rule at every size) |
| 06 matmul recheck | every `max_err` finite, as in 12 Dec | 0.00e+00 for all five kernels, times within 1% of 12 Dec | AS PREDICTED, with limits (see Notes) |
| 10 unified | explicit total 65 to 80 ms | 65.9 ms (kernel 1.48 ms) | AS PREDICTED |
| 10 unified | prefetch within 1.3x of explicit, same kernel time | 71.8 ms (1.09x), kernel 1.47 ms | AS PREDICTED |
| 10 unified | fault: kernel 80 to 250 ms, total at least 2x explicit | kernel 85.9 ms; total 128.2 ms = 1.94x | kernel AS PREDICTED; total DIFFERENT, just under 2x (near the bound) |
| 10 unified | fault: on-demand migration at 2 to 6 GB/s | 512 MiB in 85.9 ms of kernel = 6.25 GB/s (not scored in the first version of this README) | DIFFERENT, just above the range (near the bound) |
| 10 unified | GPU first touch: kernel within 2x of explicit | kernel 1.47 ms (explicit 1.48) | AS PREDICTED |
| 10 unified | GPU first touch: total dominated by the CPU reading y back | total 135.0 ms, more than the fault variant's 128.2 ms, which also reads y back; the record has no breakdown of the total | NOT SUPPORTED: the record cannot show where the time went, and the total is larger than the reasoning implies |
| 13 oob | without a tool, 0 wrong elements, exit 0 | 0, exit 0 | AS PREDICTED |
| 13 memcheck | one invalid 4-byte write at `oob.cu:10`, thread (232,0,0), block (3,0,0), 0 bytes past a 4000-byte allocation | that write, place, thread and block; the tool says "1 bytes after the nearest allocation ... of size 4000 bytes" (address = base + 4000); summary 2 errors, the second being `cudaErrorLaunchFailure` at the next `cudaDeviceSynchronize`; the program exits 2 | DIFFERENT in the count (2, not 1); the exit 2 was the alternative PREREG named |
| 14 scan | CUB 350 to 530 GB/s at 2^26 | 527.5 (int32), 528.2 (float) | AS PREDICTED |
| 14 scan | block_scan 150 to 300 GB/s, CUB 1.5x to 3x faster | 264 GB/s, CUB 2.0x | AS PREDICTED |
| 14 scan | Hillis-Steele 12 to 25 GB/s at 2^26, CUB 15x to 40x faster | 18.6 GB/s, CUB 28x | AS PREDICTED |
| 14 scan | int32 and float within 15%; float errors at most 1e-5 | within 2%; largest float error 1.5e-6 | AS PREDICTED |
| 14 histogram | uniform: CUB and privatised 100 to 450 GB/s | 355 to 438 | AS PREDICTED |
| 14 histogram | uniform: global atomics 10 to 80 GB/s, privatised at least 3x faster | 3.7 GB/s; privatised about 110x faster | DIFFERENT: global atomics 3x to 20x slower than predicted (a rate of this kernel's layout, see Notes) |
| 14 histogram | skewed: every variant slower than uniform, global atomics the most; privatised at least 3x faster than global | all slower; global keeps 65% of its uniform rate, privatised 29%, CUB 46%; privatised about 50x faster | DIFFERENT: global atomics lose the least, not the most |
| 14 histogram | single counter: global the slowest of the table, 0.5 to 20 GB/s; privatised at least 5x faster | 1.8 GB/s, slowest; privatised 62 to 64 GB/s, 35x | AS PREDICTED |
| 14 histogram | single counter: CUB in the range of privatised | 412 to 567 GB/s, faster than CUB on uniform data | DIFFERENT: CUB 7x to 9x faster than the privatised kernel (CUB merges runs of equal samples, see Notes) |
| 14 histogram | larger n raises GB/s of the hand-written kernels only slightly | hand-written kernels within 8% across 2^24 to 2^28; CUB rises with n (uniform 355 to 436, single 412 to 567) | AS PREDICTED (CUB was not predicted) |
| 14 stencil | tiled 0.27 to 0.40 ms | 0.2579 ms (520 GB/s, copy 525 GB/s) | DIFFERENT: faster, at the copy rate (near the bound, 5% below it) |
| 14 stencil | naive within 0.8x to 1.5x of tiled, not near the 24-byte 1 ms | 0.2552 ms, 0.99x of tiled | AS PREDICTED |
| 14 stencil | 165 to 250 GFLOP/s | 260 and 263 | DIFFERENT: slightly above, following the faster time (near the bound) |
| 14 stencil | max_err 0 | 0 | AS PREDICTED |
| 14 spmv | uniform: cuSPARSE 200 to 450 GB/s, scalar 100 to 350, vector 0.5x to 1.2x scalar | 309, 122, 1.12x | AS PREDICTED |
| 14 spmv | uniform ordering cuSPARSE >= scalar >= vector | vector 12% faster than scalar | DIFFERENT |
| 14 spmv | powerlaw matrix: mean about 8.5, about 27 000 rows over 32, longest 65 536 | mean 7.72, 25 678 rows over 32, longest 65 536 | DIFFERENT in the mean (the estimate ignored the cap and the rounding down) |
| 14 spmv | powerlaw: scalar at least 3x slower than vector; cuSPARSE within 2x of the faster or better | 4.1x; cuSPARSE 2.7x faster than vector | AS PREDICTED |
| 14 spmv | powerlaw ordering cuSPARSE ~ vector >> scalar | cuSPARSE > vector >> scalar | DIFFERENT: cuSPARSE well ahead of vector |
| 14 thrust | sort 1 to 3 Gkeys/s | 9.2 Gkeys/s (1.83 ms for 2^24 keys) | DIFFERENT: 3x to 9x faster |
| 14 thrust | chapter-5 one pass 520 to 590 GB/s; two passes within 5%; thrust::reduce 0.7x to 1.0x of the best | 569 and 545; 540 (-1%); 535 (0.94x) | AS PREDICTED |
| 15 p2p | `can_access_peer` 0 for every pair; peer-access rows `not_supported` | 0 for all 56 ordered pairs; all four `on` rows `not_supported` | AS PREDICTED |
| 15 p2p | staged copies 4 to 10 GB/s from 64 MiB, PIX ~ NODE | 5.70 to 5.98 GB/s, PIX and NODE alike | AS PREDICTED |
| 15 p2p | 1 MiB copies 1 to 5 GB/s | 5.65 to 5.72 for three pairs; 0.92 for the first NODE pair (0 to 4) | DIFFERENT: small copies as fast as large ones, but one outlier |
| 15 p2p | host-to-device 11 to 13 GB/s | 12.16 to 12.20 | AS PREDICTED |
| 15 allreduce | NCCL goes through host memory | log: "via SHM/direct/direct" on every connection, within a switch and across; "P2P is disabled" for the 24 ordered pairs under a common switch, and no such line for the 32 pairs across switches | AS PREDICTED |
| 15 allreduce | busbw at 1 GiB: 2pix 3 to 8; 2node >= 2pix, up to 2x; 4 GPUs 2 to 6; 8 GPUs 2 to 7 GB/s | 4.04; 7.54 (1.87x); 2.61; 2.66 | AS PREDICTED (one pair per class, see Notes) |
| 15 allreduce | algbw under 1 GB/s for 8 to 64 KiB | 4 and 8 GPUs: yes; 2 GPUs: above 1 GB/s from 32 KiB (1.32 to 2.19) | DIFFERENT for 2 GPUs |
| 15 allreduce | host_staged 1.2x to 2.5x slower than NCCL at large buffers, within 3x at small ones | 1.30x (2pix), 1.24x (2node); faster than NCCL at 8 KiB | AS PREDICTED |
| assignments | every starter FAILs (exit 1) for the stated reason | all six FAIL, exit 1: five on correctness, overlap on time | AS PREDICTED |
| assignments | overlap starter about 1.00 of one stream | 0.90 (14.9 ms against a one-stream baseline of 16.6 ms; the same code measured 14.9 ms as the reference run's baseline) | DIFFERENT: within the process-to-process variation; still a FAIL against 0.75 (see Notes on the order of timing) |
| assignments | every reference PASSes (exit 0) | all six PASS, exit 0 | AS PREDICTED |
| assignments | reference values: transpose 0.75 to 0.95 of copy, reduce 0.9 to 1.1, sgemm 0.33 to 0.42 of cuBLAS, scan 0.35 to 0.7 of CUB, softmax 0.6 to 0.95 (unfused 0.25 to 0.5), overlap 0.5 to 0.65 | 0.73, 1.06, 0.39, 0.50, 0.94 (unfused 0.46), 0.48 | DIFFERENT for transpose (0.73, near the bound of 0.75, above the 0.6 target) and overlap (0.48, near the bound of 0.5, better); the others AS PREDICTED |

## Notes

- **What the matmul recheck shows.**
  - With the fixed check, the chapter-6 kernels on the same data, on another card of the same model, give finite
    `max_err`. That card is at bus 3D; the 12 Dec card was at bus 3F.
  - `06-matmul_libraries.tsv`, whose check stops at the first NaN, also reads 0 at n = 2048 for the same kernels.
  - It cannot re-examine the 12 Dec execution itself. A NaN produced on that card, in that run, would not reappear
    here unless it came from the code or the data.
  - The binary's build is described under Build above.
- **Two cuBLAS SGEMM rates on the same GPU.**
  - `06-matmul_libraries.tsv` gives cuBLAS 14 444 GFLOP/s at n = 2048. `assignments_sgemm_*.txt` gives 9 664 to
    9 679 for the same call and size, a factor of 0.67.
  - The register-tile kernel slows by the same factor: 5 515 in `06-matmul_libraries.tsv` against 3 752 in the
    harness (its reference solution is the same kernel), a factor of 0.68. So the slowdown is not specific to cuBLAS.
  - The inputs differ. The chapter programs use the periodic pattern `(i * 37 % 101) / 101 - 0.5`; the harness uses
    seeded uniform random values in [-0.5, 0.5).
  - GPU 0's power-capping and thermal throttle counters in `nvidia-smi -q` were identical before and after the
    single-GPU part. They did not record when within the run time was lost, if any.
  - The cause is unexplained; clocks were not logged.
  - 14.4 to 14.7 TFLOP/s exceeds the peak computed for the rated 1545 MHz because the GPU clocks above it, as the
    12 Dec README explains.
- **Bit-identical matrix products depend on the size.**
  - Every kernel in `06-matmul_libraries.tsv` and `06-matmul_matmul-recheck.tsv` matches cuBLAS exactly at n = 2048
    and 4096.
  - The SGEMM harness, on its random data, reads 0 at n = 2048 but between 2.9e-7 and 1.5e-6 at n = 64, 256 and 1024.
  - Exact agreement is therefore not a rule. Why cuBLAS's summation matches the hand-written kernels at some sizes and
    not others was not established.
- **CUB's histogram on a single repeated byte.**
  - CUB's histogram agent can merge runs of equal samples before counting them ("localized RLE", the `IS_RLE_COMPRESS`
    template parameter in `cub/agent/agent_histogram.cuh`).
  - For sm_75 the dispatch selects the SM50 policy in `cub/device/dispatch/tuning/tuning_histogram.cuh`, which turns it
    on (`AgentHistogramPolicy<384, ..., true, SMEM, false>`). `cub/device/dispatch/dispatch_histogram.cuh` is the third
    file read.
  - The claim audit fetched these files from NVIDIA's CCCL repository. They were not compared with the copy in the
    CUDA 12.6 image.
  - With every byte equal, each thread's run collapses to one counter update. That fits CUB being faster on this data
    than on uniform bytes, and 7x to 9x faster than the privatised kernel, which does one shared-memory atomic per byte.
- **Global atomics.** 3.7 GB/s is the rate of this kernel's layout: 544 blocks of 256 threads, each thread four
  `atomicAdd`s per 32-bit word, on 256 counters. It is not a general figure for the GPU's atomic throughput.
- **PIX against NODE.**
  - Each class is one pair: GPUs 0 and 1 (PIX), GPUs 0 and 4 (NODE).
  - NCCL's log (`=== System`, lines 166 to 178 of `15-multigpu_nccl-info-8.txt`) shows two PCIe switches, each holding
    four GPUs and each with a 12.0 GB/s link to the CPU.
  - The host-staged all-reduce, the control in the same records, shows the same ratio: 6.08 against 3.11 GB/s (1.95x),
    where NCCL gives 1.87x.
  - This fits the shared uplink of one switch, but it rests on one pair per class.
- **Order of timing in the overlap harness.** The harness times its one-stream baseline first and the code under test
  second, in the same process. The starter's code, identical to the baseline, ran 10% faster when timed second. So the
  first timing in a process may be slower, and a 0.75 target leaves a margin that this order effect eats into.
- **Limits of the checks.**
  - `06-matmul/matmul`, `06-matmul/libraries` and the SGEMM harness check against cuBLAS, not against a CPU computation.
  - `13-races/oob` has no failure exit: it prints `wrong_elements` and exits 0 unless a CUDA call fails.
  - `05-reduction/occupancy` reports 7 of the chapter's 9 kernels (r1, r3, r4, r6, r7, r8 and the grid-sync kernel;
    r2 and r5 are left out).
  - The `host_to_device` table of `15-multigpu_p2p.tsv` covers the 6 GPUs that appear in the measured pairs (0, 1, 3,
    4, 5, 7), not all 8.
  - In `14-patterns/scan` the output buffers are not cleared between sizes. A larger size's check could pass on the
    first part of a buffer that a smaller size already filled correctly, if a kernel failed to write it. CUB's output
    is cleared before each size; the block scan's and Hillis-Steele's buffers are not.
  - The program checks (`check` column) read `ok` everywhere, so this run does not show that they can fail. The
    assignment harnesses, which compare in the same way, did fail the starters: NaN left in place, -1 left in place, a
    sum of 0, and a time above the target.
- **The baseline in the transpose harness varies between processes.** Its naive transpose ran at 213 GB/s in one process
  and 156 GB/s in the other.
- **The `yours` rows of the starters.** In `assignments_*_starter.txt` they time kernels that do nothing. Their rates mean
  nothing; the verdict line is what counts.
- **Changes to this README.** It was revised after a claim audit: corrected times, the recheck's limits, process-to-process
  variation, the rows marked near the bound, and the notes above. No recorded file was edited by hand, and there were no
  reruns.
