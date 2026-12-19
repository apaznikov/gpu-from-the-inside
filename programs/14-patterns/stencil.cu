// Chapter 14: one sweep of a 2D 5-point Jacobi stencil on a 4096 x 4096 float grid.
// Every interior point becomes the mean of its four neighbours; the border stays fixed.
// (1) naive: each thread reads its four neighbours from global memory (the caches may
//     catch the reuse between neighbouring threads);
// (2) shared-memory tile: a block loads a 32 x 8 tile plus a one-point halo once, then
//     every thread reads its neighbours from shared memory.
// The "roofline" table gives the byte and FLOP counts per point that place the kernel on a
// roofline, and the device-to-device copy rate measured here as the bandwidth ceiling.
#include "../common/bench.cuh"
#include <cmath>

constexpr int N = 4096, BX = 32, BY = 8;

__host__ __device__ inline float jacobi(float up, float down, float left, float right) {
  return 0.25f * ((up + down) + (left + right));
}

__global__ void naive(const float* in, float* out) {
  int x = blockIdx.x * BX + threadIdx.x, y = blockIdx.y * BY + threadIdx.y, i = y * N + x;
  if (x == 0 || y == 0 || x == N - 1 || y == N - 1) { out[i] = in[i]; return; }
  out[i] = jacobi(in[i - N], in[i + N], in[i - 1], in[i + 1]);
}

__global__ void tiled(const float* in, float* out) {
  __shared__ float s[BY + 2][BX + 2];
  int tx = threadIdx.x, ty = threadIdx.y;
  int x = blockIdx.x * BX + tx, y = blockIdx.y * BY + ty, i = y * N + x;
  s[ty + 1][tx + 1] = in[i];
  // The halo: one row above and below, one column left and right (inside the grid only).
  if (ty == 0 && y > 0) s[0][tx + 1] = in[i - N];
  if (ty == BY - 1 && y < N - 1) s[BY + 1][tx + 1] = in[i + N];
  if (tx == 0 && x > 0) s[ty + 1][0] = in[i - 1];
  if (tx == BX - 1 && x < N - 1) s[ty + 1][BX + 1] = in[i + 1];
  __syncthreads();
  if (x == 0 || y == 0 || x == N - 1 || y == N - 1) { out[i] = s[ty + 1][tx + 1]; return; }
  out[i] = jacobi(s[ty][tx + 1], s[ty + 2][tx + 1], s[ty + 1][tx], s[ty + 1][tx + 2]);
}

int main() {
  device_header();
  const size_t pts = (size_t)N * N, bytes = pts * 4;
  std::vector<float> h(pts), ref(pts), tmp(pts), got(pts);
  for (int y = 0; y < N; y++)
    for (int x = 0; x < N; x++) h[(size_t)y * N + x] = float((x * 7 + y * 13) % 64) / 64.f;
  // CPU reference: 10 sweeps, the same expression in the same order as the kernels.
  const int SWEEPS = 10;
  ref = h;
  for (int s = 0; s < SWEEPS; s++) {
    for (int y = 0; y < N; y++)
      for (int x = 0; x < N; x++) {
        size_t i = (size_t)y * N + x;
        tmp[i] = (x == 0 || y == 0 || x == N - 1 || y == N - 1) ? ref[i]
                 : jacobi(ref[i - N], ref[i + N], ref[i - 1], ref[i + 1]);
      }
    ref.swap(tmp);
  }
  float *a, *b;
  CK(cudaMalloc(&a, bytes));
  CK(cudaMalloc(&b, bytes));
  dim3 grid(N / BX, N / BY), block(BX, BY);
  std::printf("# grid\t%d x %d float\n# bytes\t8 per point (each value read once and written once)\n"
              "# flops\t4 per point (3 additions, 1 multiplication)\n", N, N);
  std::printf("table\tsweep\nvariant\tms\tgbps\tgflops\tmax_err\tcheck\n");
  int failures = 0;
  auto run = [&](const char* name, auto kernel) {
    // Correctness: 10 sweeps from the initial grid, ping-pong between a and b.
    CK(cudaMemcpy(a, h.data(), bytes, cudaMemcpyHostToDevice));
    for (int s = 0; s < SWEEPS; s++) { kernel<<<grid, block>>>(a, b); std::swap(a, b); }
    CK(cudaMemcpy(got.data(), a, bytes, cudaMemcpyDeviceToHost));
    double e = 0;
    for (size_t i = 0; i < pts; i++) {
      double d = std::fabs((double)got[i] - ref[i]);
      if (std::isnan(d)) { e = d; break; }  // a NaN anywhere fails the check
      if (d > e) e = d;
    }
    bool ok = e <= 1e-6;
    if (!ok) failures++;
    // Time: one sweep (a to b), median of the timed launches.
    float ms = time_ms([&] { kernel<<<grid, block>>>(a, b); });
    std::printf("%s\t%.4f\t%.1f\t%.1f\t%.2e\t%s\n", name, ms, 8.0 * pts / ms / 1e6, 4.0 * pts / ms / 1e6, e,
                ok ? "ok" : "WRONG");
  };
  run("naive_global", naive);
  run("shared_tile_halo", tiled);
  float ms = time_ms([&] { CK(cudaMemcpyAsync(b, a, bytes, cudaMemcpyDeviceToDevice)); });
  std::printf("table\troofline\nquantity\tvalue\n");
  std::printf("bytes_per_point_min\t8\nbytes_per_point_no_reuse\t24\nflops_per_point\t4\n"
              "intensity_flop_per_byte\t0.5\ncopy_gbps\t%.1f\n", 2.0 * bytes / ms / 1e6);
  if (failures) std::fprintf(stderr, "%d stencils were wrong\n", failures);
  return failures ? 3 : 0;
}
