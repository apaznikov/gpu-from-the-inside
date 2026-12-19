// Test and benchmark for the transpose assignment. Do not edit; edit transpose.cu.
#include "../common/harness.cuh"
#ifndef STUDENT
#define STUDENT "transpose.cu"
#endif
#include STUDENT

constexpr double TARGET = 0.6;  // of the device-to-device copy rate

__global__ void naive_transpose(const float* in, float* out, int rows, int cols) {  // for comparison
  int c = blockIdx.x * blockDim.x + threadIdx.x, r = blockIdx.y * blockDim.y + threadIdx.y;
  if (r < rows && c < cols) out[(size_t)c * rows + r] = in[(size_t)r * cols + c];
}

int main() {
  device_header();
  Verdict v;
  std::printf("table\tcorrectness\nrows\tcols\twrong_elements\n");
  const int shapes[][2] = {{1, 1}, {33, 17}, {1000, 1000}, {4100, 2052}, {8192, 8192}};
  float *in, *out;
  const size_t MAX = size_t(8192) * 8192;
  CK(cudaMalloc(&in, MAX * 4));
  CK(cudaMalloc(&out, MAX * 4));
  uint64_t seed = 1;
  for (auto& s : shapes) {
    int rows = s[0], cols = s[1];
    size_t n = size_t(rows) * cols;
    std::vector<float> h(n), got(n);
    for (auto& x : h) x = unit(seed);
    CK(cudaMemcpy(in, h.data(), n * 4, cudaMemcpyHostToDevice));
    CK(cudaMemset(out, 0xff, n * 4));  // NaN everywhere, so an element never written cannot pass
    transpose(in, out, rows, cols);
    SOFT(v, cudaGetLastError());
    SOFT(v, cudaDeviceSynchronize());
    CK(cudaMemcpy(got.data(), out, n * 4, cudaMemcpyDeviceToHost));
    long bad = 0;
    for (int r = 0; r < rows; r++)
      for (int c = 0; c < cols; c++) bad += !(got[(size_t)c * rows + r] == h[(size_t)r * cols + c]);
    std::printf("%d\t%d\t%ld\n", rows, cols, bad);
    v.require(bad == 0, "transpose of " + std::to_string(rows) + " x " + std::to_string(cols) + " is wrong");
  }
  const int R = 8192, C = 8192;
  const double bytes = 2.0 * R * C * 4;
  double copy = copy_gbps(size_t(R) * C * 4);
  float ms_naive = time_ms([&] { naive_transpose<<<dim3(C / 32, R / 8), dim3(32, 8)>>>(in, out, R, C); });
  float ms = time_ms([&] { transpose(in, out, R, C); });
  std::printf("table\tbandwidth\nvariant\tms\tgbps\tof_copy\n");
  std::printf("copy\t%.4f\t%.1f\t1.00\n", bytes / copy / 1e6, copy);
  std::printf("naive\t%.4f\t%.1f\t%.2f\n", ms_naive, bytes / ms_naive / 1e6, bytes / ms_naive / 1e6 / copy);
  std::printf("yours\t%.4f\t%.1f\t%.2f\n", ms, bytes / ms / 1e6, bytes / ms / 1e6 / copy);
  std::printf("target\t\t\t%.2f\n", TARGET);
  v.require(bytes / ms / 1e6 >= TARGET * copy, "below the bandwidth target");
  return v.finish();
}
