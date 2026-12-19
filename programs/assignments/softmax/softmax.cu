// Assignment: a fused row softmax (chapters 8 and 11).
// For each row of a rows x cols row-major float matrix:
//   out[r][j] = exp(in[r][j] - m) / sum_k exp(in[r][k] - m),  m = max_k in[r][k].
//
// Three kernels (the maximum, the sum of exponentials, the division) read the matrix from
// memory three times and write intermediate results; one kernel that keeps a row on chip
// reads it once and writes the result once. Subtracting the maximum keeps exp() finite:
// one test has values near 100, where exp() overflows a float.
//
// Build and test (see README.md):   make softmax && ./softmax/test
// The harness checks several shapes and every timed call, and passes when a 16384 x 1024
// softmax runs at least TARGET (in test.cu) times as fast as the harness's own unfused
// three-kernel version.
// Keep the signature of softmax_rows (softmax.h); the launch configuration is yours. Do not
// call a library: the build rejects a file that uses cuBLAS, CUB or Thrust.
#include "softmax.h"

__global__ void softmax_kernel(const float* in, float* out, int rows, int cols) {
  // TODO: one thread block per row is a good start.
}

void softmax_rows(const float* in, float* out, int rows, int cols) {
  softmax_kernel<<<rows, 256>>>(in, out, rows, cols);
}
