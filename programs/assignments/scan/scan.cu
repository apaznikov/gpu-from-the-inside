// Assignment: an inclusive prefix sum (scan) of int32 (chapter 14).
// out[i] = in[0] + in[1] + ... + in[i] for 0 <= i < n; n can be any positive number.
//
// One kernel per step over the whole array (Hillis-Steele) does log2(n) passes over memory.
// A work-efficient scan reads and writes each element a constant number of times: scan
// tiles inside thread blocks, scan the tiles' totals, and add each tile's offset to it.
// `scratch` is a GPU buffer of SCRATCH_BYTES bytes (scan.h) for the tile totals.
//
// Build and test (see README.md):   make scan && ./scan/test
// The harness checks the result on several sizes and on every timed call, and passes when
// your scan of 2^24 elements reaches TARGET (in test.cu) of the speed of CUB's
// DeviceScan::InclusiveSum.
// Keep the signature of inclusive_scan (scan.h). Do not call a library: the build rejects a
// file that uses cuBLAS, CUB or Thrust.
#include "scan.h"

void inclusive_scan(const int* in, int* out, int n, void* scratch) {
  // TODO: write the kernels above this function and launch them here.
}
