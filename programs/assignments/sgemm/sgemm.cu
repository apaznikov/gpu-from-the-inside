// Assignment: a tiled SGEMM measured against cuBLAS (chapter 6).
// C = A * B for n x n row-major float matrices in GPU memory; n is a multiple of 64.
//
// A straightforward kernel reads A and B from global memory n times over. Tiles in shared
// memory cut that traffic; tiles of C held in registers, several outputs per thread, cut
// the shared-memory traffic in turn. The target needs both.
//
// Build and test:   make sgemm   (in programs/assignments)
// The harness checks C against cuBLAS for several n and passes when your kernel reaches
// TARGET (in test.cu) of cuBLAS's GFLOP/s at n = 2048.
// You may change the launch configuration in sgemm(); keep its signature, and do not call
// a library.

__global__ void sgemm_kernel(const float* A, const float* B, float* C, int n) {
  // TODO: compute a tile of C per thread block.
}

void sgemm(const float* A, const float* B, float* C, int n) {
  dim3 block(16, 16);
  dim3 grid(n / 16, n / 16);
  sgemm_kernel<<<grid, block>>>(A, B, C, n);
}
