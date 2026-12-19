// Assignment: a tiled SGEMM measured against cuBLAS (chapter 6).
// C = A * B for n x n row-major float matrices in GPU memory; n is a multiple of 64.
//
// A straightforward kernel reads A and B from global memory n times over. Tiles in shared
// memory cut that traffic; tiles of C held in registers, several outputs per thread, cut
// the shared-memory traffic in turn. The target needs both.
//
// Build and test (see README.md):   make sgemm && ./sgemm/test
// The harness checks C against cuBLAS for several n and on every timed call, and passes
// when your kernel reaches TARGET (in test.cu) of cuBLAS's GFLOP/s at n = 2048.
// Keep the signature of sgemm() (sgemm.h); the launch configuration is yours. Do not call a
// library: the build rejects a file that uses cuBLAS, CUB or Thrust.
#include "sgemm.h"

__global__ void sgemm_kernel(const float* A, const float* B, float* C, int n) {
  // TODO: compute a tile of C per thread block.
}

void sgemm(const float* A, const float* B, float* C, int n) {
  dim3 block(16, 16);
  dim3 grid(n / 16, n / 16);
  sgemm_kernel<<<grid, block>>>(A, B, C, n);
}
