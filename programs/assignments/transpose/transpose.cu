// Assignment: a tiled matrix transpose (chapters 3 and 4).
// out (cols x rows) = transpose of in (rows x cols), both row-major float.
//
// A thread per element that reads a row and writes a column makes one of the two accesses
// strided, and the strided one moves 32 sectors for a warp's 32 floats. Stage the data in
// shared memory instead: a block reads a tile with coalesced loads, then writes the
// transposed tile with coalesced stores. Mind the shared-memory banks when the block reads
// the tile back by columns, and matrices whose sides are not multiples of the tile.
//
// Build and test (see README.md):   make transpose && ./transpose/test
// The harness checks the result on several shapes and on every timed call. It passes when
// the transpose of an 8192 x 8192 matrix reaches TARGET_COPY (in test.cu) of the
// device-to-device copy rate and TARGET_NAIVE times the speed of a naive transpose.
// Keep the signature of transpose() (transpose.h); the launch configuration is yours.
// Do not call a library: the build rejects a file that uses cuBLAS, CUB or Thrust.
#include "transpose.h"

__global__ void transpose_kernel(const float* in, float* out, int rows, int cols) {
  // TODO: load a tile of `in` into shared memory, synchronise, and store it transposed.
}

void transpose(const float* in, float* out, int rows, int cols) {
  dim3 block(32, 8);
  dim3 grid((cols + 31) / 32, (rows + 31) / 32);
  transpose_kernel<<<grid, block>>>(in, out, rows, cols);
}
