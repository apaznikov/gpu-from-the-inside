// Assignment: an inclusive prefix sum (scan) of int32 (chapter 14).
// out[i] = in[0] + in[1] + ... + in[i] for 0 <= i < n; n can be any positive number.
//
// One kernel per step over the whole array (Hillis-Steele) does log2(n) passes over memory.
// A work-efficient scan reads and writes each element a constant number of times: scan
// tiles inside thread blocks, scan the tiles' totals, and add each tile's offset to it.
// `scratch` is a GPU buffer of SCRATCH_BYTES bytes for the tile totals.
//
// Build and test:   make scan   (in programs/assignments)
// The harness checks the result on several sizes and passes when your scan of 2^24
// elements reaches TARGET (in test.cu) of the speed of CUB's DeviceScan::InclusiveSum.
// Do not call a library (CUB, Thrust); keep the signature of inclusive_scan.

constexpr size_t SCRATCH_BYTES = size_t(64) << 20;

void inclusive_scan(const int* in, int* out, int n, void* scratch) {
  // TODO: write the kernels above this function and launch them here.
}
