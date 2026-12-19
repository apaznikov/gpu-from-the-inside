// Chapter 5, occupancy and a single-kernel reduction.
// (1) What the occupancy API says about the chapter's reduce kernels, which are included
//     from reduce.cu unchanged (its main is renamed here): registers and shared memory per
//     thread block, and resident blocks and warps per SM at several block sizes. The kernels
//     are written for 256 threads; the other sizes are what the API answers for the same
//     code, they are not launched.
// (2) The warp-shuffle reduction (r8) to one number on 2^25 floats in two launches (a
//     second launch adds the per-block sums), against one launch that uses a cooperative
//     grid-wide barrier, grid.sync(), between the two phases.
#include "../common/bench.cuh"
#include <cooperative_groups.h>
#define main chapter5_main
#include "reduce.cu"
#undef main
namespace cg = cooperative_groups;

__global__ void reduce_grid_sync(const float* in, float* partial, float* out, unsigned n) {
  cg::grid_group grid = cg::this_grid();
  __shared__ float w[B / 32];
  unsigned t = threadIdx.x;
  float acc = 0;
  for (unsigned i = blockIdx.x * B + t; i < n; i += gridDim.x * B) acc += in[i];
  for (int o = 16; o > 0; o >>= 1) acc += __shfl_down_sync(0xffffffffu, acc, o);
  if ((t & 31) == 0) w[t / 32] = acc;
  __syncthreads();
  if (t < 32) {
    acc = t < B / 32 ? w[t] : 0;
    for (int o = 16; o > 0; o >>= 1) acc += __shfl_down_sync(0xffffffffu, acc, o);
    if (t == 0) partial[blockIdx.x] = acc;
  }
  grid.sync();  // every block's partial sum is now visible to every block
  if (blockIdx.x != 0) return;
  acc = 0;
  for (unsigned i = t; i < gridDim.x; i += B) acc += partial[i];
  for (int o = 16; o > 0; o >>= 1) acc += __shfl_down_sync(0xffffffffu, acc, o);
  if ((t & 31) == 0) w[t / 32] = acc;
  __syncthreads();
  if (t < 32) {
    acc = t < B / 32 ? w[t] : 0;
    for (int o = 16; o > 0; o >>= 1) acc += __shfl_down_sync(0xffffffffu, acc, o);
    if (t == 0) *out = acc;
  }
}

int main() {
  device_header();
  cudaDeviceProp p;
  CK(cudaGetDeviceProperties(&p, 0));
  const int max_warps = p.maxThreadsPerMultiProcessor / 32;
  std::printf("# max_warps_per_sm\t%d\n# max_blocks_per_sm\t%d\n# regs_per_sm\t%d\n# smem_per_sm\t%zu\n",
              max_warps, p.maxBlocksPerMultiProcessor, p.regsPerMultiprocessor, p.sharedMemPerMultiprocessor);
  struct K { const char* name; const void* f; };
  const K ks[] = {{"r1_interleaved_divergent", (const void*)r1}, {"r3_sequential_addressing", (const void*)r3},
                  {"r4_add_during_load", (const void*)r4},       {"r6_fully_unrolled", (const void*)r6},
                  {"r7_many_per_thread", (const void*)r7},       {"r8_warp_shuffle", (const void*)r8},
                  {"grid_sync", (const void*)reduce_grid_sync}};
  std::printf("table\tkernels\nkernel\tregs_per_thread\tstatic_smem_bytes\tsuggested_block\n");
  for (const K& k : ks) {
    cudaFuncAttributes a;
    CK(cudaFuncGetAttributes(&a, k.f));
    int min_grid = 0, block = 0;
    CK(cudaOccupancyMaxPotentialBlockSize(&min_grid, &block, k.f, 0, 0));
    std::printf("%s\t%d\t%zu\t%d\n", k.name, a.numRegs, a.sharedSizeBytes, block);
  }
  std::printf("table\toccupancy\nkernel\tblock\tblocks_per_sm\twarps_per_sm\toccupancy\n");
  for (const K& k : ks)
    for (int block = 64; block <= 1024; block <<= 1) {
      int nb = 0;
      CK(cudaOccupancyMaxActiveBlocksPerMultiprocessor(&nb, k.f, block, 0));
      int warps = nb * block / 32;
      std::printf("%s\t%d\t%d\t%d\t%.3f\n", k.name, block, nb, warps, double(warps) / max_warps);
    }
  // A cooperative launch needs every block resident at once, so the grid is the number of
  // SMs times the blocks per SM that the occupancy API allows, the largest grid it accepts.
  int coop = 0;
  CK(cudaDeviceGetAttribute(&coop, cudaDevAttrCooperativeLaunch, 0));
  int per_sm = 0;
  CK(cudaOccupancyMaxActiveBlocksPerMultiprocessor(&per_sm, reduce_grid_sync, B, 0));
  const unsigned N = 1u << 25, G = p.multiProcessorCount * per_sm;
  std::printf("# cooperative_launch\t%d\n# grid_sync_blocks\t%u (%d per SM)\n", coop, G, per_sm);
  float *in, *partial, *out;
  CK(cudaMalloc(&in, N * 4));
  CK(cudaMalloc(&partial, G * 4));
  CK(cudaMalloc(&out, 4));
  std::vector<float> h(N, 1.0f);
  CK(cudaMemcpy(in, h.data(), N * 4, cudaMemcpyHostToDevice));
  int failures = 0;
  std::printf("table\tsingle_kernel\nvariant\tblocks\tms\tgbps\tsum\tcheck\n");
  auto run = [&](const char* name, unsigned blocks, auto launch) {
    CK(cudaMemset(out, 0, 4));
    float ms = time_ms(launch);
    float s = 0;
    CK(cudaMemcpy(&s, out, 4, cudaMemcpyDeviceToHost));
    bool ok = s == float(N);
    failures += !ok;
    std::printf("%s\t%u\t%.4f\t%.1f\t%.0f\t%s\n", name, blocks, ms, N * 4.0 / ms / 1e6, s, ok ? "ok" : "WRONG");
  };
  // Same grid for both, so the only difference is the second launch against the barrier.
  run("two_launches_r8", G, [&] { r8<<<G, B>>>(in, partial, N); r8<<<1, B>>>(partial, out, G); });
  unsigned n = N;
  void* args[] = {&in, &partial, &out, &n};
  run("one_launch_grid_sync", G, [&] {
    CK(cudaLaunchCooperativeKernel((const void*)reduce_grid_sync, G, B, args, 0, 0));
  });
  if (failures) std::fprintf(stderr, "%d sums were wrong\n", failures);
  return failures ? 3 : 0;
}
