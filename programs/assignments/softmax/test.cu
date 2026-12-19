// Test and benchmark for the softmax assignment. Do not edit; edit softmax.cu.
#include "../common/harness.cuh"
#include "softmax.h"
#include <cfloat>
using namespace harness;

// At least this many times the speed of the unfused three-kernel version below. A fused
// kernel moves 2 bytes per element byte of input (read once, write once); the unfused one
// reads the input three times, writes it once and adds two small passes, so a fused kernel
// at the same bandwidth is about 2x faster. The 20 Dec record: fused reference 0.94 of the
// copy rate, unfused 0.46, a factor of 2.0. 1.5 leaves room for a GPU whose cache holds
// part of the matrix between the unfused kernels.
constexpr double TARGET = 1.5;
constexpr double CEILING = 1.3;  // above this fraction of the copy rate the work was not done
constexpr double TOL = 1e-3;     // relative error, with an absolute floor of 1e-6

// The unfused version: the baseline and the reference for every timed call.
__device__ float block_reduce(float x, bool is_max) {
  __shared__ float w[32];
  for (int o = 16; o > 0; o >>= 1) {
    float y = __shfl_xor_sync(0xffffffffu, x, o);
    x = is_max ? fmaxf(x, y) : x + y;
  }
  __syncthreads();
  if ((threadIdx.x & 31) == 0) w[threadIdx.x / 32] = x;
  __syncthreads();
  x = threadIdx.x < blockDim.x / 32 ? w[threadIdx.x] : (is_max ? -FLT_MAX : 0.f);
  for (int o = 16; o > 0; o >>= 1) {
    float y = __shfl_xor_sync(0xffffffffu, x, o);
    x = is_max ? fmaxf(x, y) : x + y;
  }
  return x;  // valid in warp 0
}
__global__ void row_max(const float* in, float* m, int cols) {
  float x = -FLT_MAX;
  for (int j = threadIdx.x; j < cols; j += blockDim.x) x = fmaxf(x, in[(size_t)blockIdx.x * cols + j]);
  x = block_reduce(x, true);
  if (threadIdx.x == 0) m[blockIdx.x] = x;
}
__global__ void row_expsum(const float* in, const float* m, float* s, int cols) {
  float x = 0;
  for (int j = threadIdx.x; j < cols; j += blockDim.x) x += expf(in[(size_t)blockIdx.x * cols + j] - m[blockIdx.x]);
  x = block_reduce(x, false);
  if (threadIdx.x == 0) s[blockIdx.x] = x;
}
__global__ void row_divide(const float* in, const float* m, const float* s, float* out, int cols) {
  for (int j = threadIdx.x; j < cols; j += blockDim.x) {
    size_t i = (size_t)blockIdx.x * cols + j;
    out[i] = expf(in[i] - m[blockIdx.x]) / s[blockIdx.x];
  }
}

int main() {
  device_header();
  uint64_t seed_v = seed();
  uint64_t& s = seed_v;
  Verdict v;
  const int R = 16384, C = 1024;
  const size_t N = size_t(R) * C;
  float *in, *out, *ref, *copy_out, *m, *sum;
  HK(cudaMalloc(&in, N * 4));
  HK(cudaMalloc(&out, N * 4));
  HK(cudaMalloc(&ref, N * 4));
  HK(cudaMalloc(&copy_out, N * 4));
  HK(cudaMalloc(&m, R * 4));
  HK(cudaMalloc(&sum, R * 4));
  auto unfused = [&](int rows, int cols, float* dst) {
    row_max<<<rows, 256>>>(in, m, cols);
    row_expsum<<<rows, 256>>>(in, m, sum, cols);
    row_divide<<<rows, 256>>>(in, m, sum, dst, cols);
  };
  std::vector<float> h(N), got(N);
  // Largest error relative to each value (with an absolute floor), against double precision.
  auto cpu_err = [&](const std::vector<float>& x, const std::vector<float>& y, int rows, int cols) {
    double e = 0;
    for (int r = 0; r < rows; r++) {
      const float* a = &x[size_t(r) * cols];
      double mx = a[0], sm = 0;
      for (int j = 0; j < cols; j++) mx = std::max(mx, (double)a[j]);
      for (int j = 0; j < cols; j++) sm += std::exp(a[j] - mx);
      for (int j = 0; j < cols; j++) {
        double rf = std::exp(a[j] - mx) / sm, d = std::fabs(y[size_t(r) * cols + j] - rf) / (rf + 1e-6);
        if (std::isnan(d)) return d;
        if (d > e) e = d;
      }
    }
    return e;
  };
  std::printf("table\tcorrectness\nrows\tcols\tvalues\tmax_err\n");
  struct Case { int rows, cols; float lo, hi; };
  const Case cases[] = {{1, 1, -10, 10}, {3, 7, -10, 10}, {1000, 1000, -10, 10}, {64, 4097, -10, 10},
                        {256, 1024, 80, 100}, {R, C, -10, 10}};  // the timed shape last
  for (const Case& c : cases) {
    size_t n = size_t(c.rows) * c.cols;
    for (size_t i = 0; i < n; i++) h[i] = c.lo + (c.hi - c.lo) * unit(s);
    HK(cudaMemcpy(in, h.data(), n * 4, cudaMemcpyHostToDevice));
    HK(cudaMemset(out, 0xff, n * 4));  // NaN: an element never written fails
    HK(cudaDeviceSynchronize());  // the harness's memset is finished before the student's code runs, on any stream
    stage() = 1;
    softmax_rows(in, out, c.rows, c.cols);
    SOFT(v, cudaGetLastError());
    SOFT(v, cudaDeviceSynchronize());
    HK(cudaMemcpy(got.data(), out, n * 4, cudaMemcpyDeviceToHost));
    double e = cpu_err(h, got, c.rows, c.cols);
    std::printf("%d\t%d\t%g..%g\t%.2e\n", c.rows, c.cols, c.lo, c.hi, e);
    v.require(e <= TOL, "wrong softmax for " + std::to_string(c.rows) + " x " + std::to_string(c.cols));
  }
  // The timed input is the last correctness input. The unfused version is the reference
  // for every timed call; check it once against the CPU.
  unfused(R, C, ref);
  HK(cudaMemcpy(got.data(), ref, N * 4, cudaMemcpyDeviceToHost));
  if (!(cpu_err(h, got, R, C) <= TOL)) { std::fprintf(stderr, "reference wrong\n"); std::exit(2); }
  Arm copy{"copy", [&] { HK(cudaMemcpyAsync(copy_out, in, N * 4, cudaMemcpyDeviceToDevice)); }};
  Arm base{"unfused_3_kernels", [&] { unfused(R, C, ref); }};
  Arm yours{"yours", [&] { softmax_rows(in, out, R, C); }};
  yours.student = true;
  yours.before = [&] { HK(cudaMemset(out, 0xff, N * 4)); };
  yours.check = [&] { return bad_f(out, ref, N, 1e-6f, float(TOL)) == 0; };
  // Before every round one input element changes, which changes its whole row.
  measure({&copy, &base, &yours}, [&] {
    size_t p = mix(s) % N;
    float x = 10.f + 5.f * unit(s);  // above the row's values: its row changes visibly
    HK(cudaMemcpy(in + p, &x, 4, cudaMemcpyHostToDevice));
  });
  print_arms({&copy, &base, &yours});
  const double bytes = 2.0 * N * 4;
  double g_copy = bytes / copy.median() / 1e6, ratio = base.median() / yours.median();
  std::printf("table\tspeed\nvariant\tgbps\tof_copy\tof_unfused\n");
  std::printf("copy\t%.1f\t1.00\t\nunfused_3_kernels\t%.1f\t%.2f\t1.00\nyours\t%.1f\t%.2f\t%.2f\ntarget\t\t\t%.2f\n", g_copy,
              bytes / base.median() / 1e6, bytes / base.median() / 1e6 / g_copy, bytes / yours.median() / 1e6,
              bytes / yours.median() / 1e6 / g_copy, ratio, TARGET);
  v.require(yours.wrong == 0, std::to_string(yours.wrong) + " of " + std::to_string(yours.calls) +
                                  " timed calls gave a wrong result");
  v.require(bytes / yours.median() / 1e6 <= CEILING * g_copy, "implausibly fast: was the work skipped?");
  v.require(ratio >= TARGET, "not enough faster than the unfused version");
  return v.finish();
}
