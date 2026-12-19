// Test and benchmark for the softmax assignment. Do not edit; edit softmax.cu.
#include "../common/harness.cuh"
#include <cfloat>
#ifndef STUDENT
#define STUDENT "softmax.cu"
#endif
#include STUDENT

constexpr double TARGET = 0.5;  // of the device-to-device copy rate

// The unfused version, for comparison: one block per row in each of three kernels.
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
  Verdict v;
  const int R = 16384, C = 1024;
  float *in, *out, *m, *s;
  CK(cudaMalloc(&in, size_t(R) * C * 4));
  CK(cudaMalloc(&out, size_t(R) * C * 4));
  CK(cudaMalloc(&m, R * 4));
  CK(cudaMalloc(&s, R * 4));
  std::printf("table\tcorrectness\nrows\tcols\tvalues\tmax_err\n");
  struct Case { int rows, cols; float lo, hi; };
  const Case cases[] = {{1, 1, -10, 10}, {3, 7, -10, 10}, {1000, 1000, -10, 10}, {64, 4097, -10, 10},
                        {256, 1024, 80, 100}, {R, C, -10, 10}};
  uint64_t seed = 5;
  for (const Case& c : cases) {
    size_t n = size_t(c.rows) * c.cols;
    std::vector<float> h(n), got(n);
    for (auto& x : h) x = c.lo + (c.hi - c.lo) * unit(seed);
    CK(cudaMemcpy(in, h.data(), n * 4, cudaMemcpyHostToDevice));
    CK(cudaMemset(out, 0xff, n * 4));  // NaN: an element never written fails
    softmax_rows(in, out, c.rows, c.cols);
    SOFT(v, cudaGetLastError());
    SOFT(v, cudaDeviceSynchronize());
    CK(cudaMemcpy(got.data(), out, n * 4, cudaMemcpyDeviceToHost));
    // Error relative to each value, with an absolute floor for values near zero.
    double e = 0;
    for (int r = 0; r < c.rows; r++) {
      const float* x = &h[size_t(r) * c.cols];
      double mx = x[0], sum = 0;
      for (int j = 0; j < c.cols; j++) mx = std::max(mx, (double)x[j]);
      for (int j = 0; j < c.cols; j++) sum += std::exp(x[j] - mx);
      for (int j = 0; j < c.cols; j++) {
        double ref = std::exp(x[j] - mx) / sum, d = std::fabs(got[size_t(r) * c.cols + j] - ref) / (ref + 1e-6);
        if (std::isnan(d)) { e = d; break; }
        if (d > e) e = d;
      }
      if (std::isnan(e)) break;
    }
    std::printf("%d\t%d\t%g..%g\t%.2e\n", c.rows, c.cols, c.lo, c.hi, e);
    v.require(e <= 1e-3, "wrong softmax for " + std::to_string(c.rows) + " x " + std::to_string(c.cols));
  }
  const double bytes = 2.0 * R * C * 4;
  double copy = copy_gbps(size_t(R) * C * 4);
  float ms_unfused = time_ms([&] {
    row_max<<<R, 256>>>(in, m, C);
    row_expsum<<<R, 256>>>(in, m, s, C);
    row_divide<<<R, 256>>>(in, m, s, out, C);
  });
  float ms = time_ms([&] { softmax_rows(in, out, R, C); });
  std::printf("table\tbandwidth\nvariant\tms\tgbps\tof_copy\n");
  std::printf("copy\t\t%.1f\t1.00\n", copy);
  std::printf("unfused_3_kernels\t%.4f\t%.1f\t%.2f\n", ms_unfused, bytes / ms_unfused / 1e6,
              bytes / ms_unfused / 1e6 / copy);
  std::printf("yours\t%.4f\t%.1f\t%.2f\ntarget\t\t\t%.2f\n", ms, bytes / ms / 1e6, bytes / ms / 1e6 / copy, TARGET);
  v.require(bytes / ms / 1e6 >= TARGET * copy, "below the bandwidth target");
  return v.finish();
}
