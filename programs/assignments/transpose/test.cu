// Test and benchmark for the transpose assignment. Do not edit; edit transpose.cu.
#include "../common/harness.cuh"
#include "transpose.h"
using namespace harness;

constexpr double TARGET_COPY = 0.6;   // at least this fraction of the device-to-device copy rate
constexpr double TARGET_NAIVE = 1.5;  // and at least this many times the speed of the naive transpose
constexpr double CEILING = 1.3;       // above this fraction of the copy rate the work was not done

__global__ void naive_transpose(const float* in, float* out, int rows, int cols) {
  int c = blockIdx.x * blockDim.x + threadIdx.x, r = blockIdx.y * blockDim.y + threadIdx.y;
  if (r < rows && c < cols) out[(size_t)c * rows + r] = in[(size_t)r * cols + c];
}

int main() {
  device_header();
  uint64_t s = seed();
  Verdict v;
  const int R = 8192, C = 8192;
  const size_t N = size_t(R) * C;
  float *in, *out, *naive_out, *copy_out;
  HK(cudaMalloc(&in, N * 4));
  HK(cudaMalloc(&out, N * 4));
  HK(cudaMalloc(&naive_out, N * 4));
  HK(cudaMalloc(&copy_out, N * 4));
  std::vector<float> h(N), got(N);
  std::printf("table\tcorrectness\nrows\tcols\twrong_elements\n");
  const int shapes[][2] = {{1, 1}, {33, 17}, {1000, 1000}, {4100, 2052}, {R, C}};  // the timed shape last
  for (auto& sh : shapes) {
    int rows = sh[0], cols = sh[1];
    size_t n = size_t(rows) * cols;
    for (size_t i = 0; i < n; i++) h[i] = unit(s);
    HK(cudaMemcpy(in, h.data(), n * 4, cudaMemcpyHostToDevice));
    HK(cudaMemset(out, 0xff, n * 4));  // NaN: an element never written cannot pass
    HK(cudaDeviceSynchronize());  // the harness's memset is finished before the student's code runs, on any stream
    stage() = 1;
    transpose(in, out, rows, cols);
    SOFT(v, cudaGetLastError());
    SOFT(v, cudaDeviceSynchronize());
    HK(cudaMemcpy(got.data(), out, n * 4, cudaMemcpyDeviceToHost));
    long bad = 0;
    for (int r = 0; r < rows; r++)
      for (int c = 0; c < cols; c++) bad += !(got[(size_t)c * rows + r] == h[(size_t)r * cols + c]);
    std::printf("%d\t%d\t%ld\n", rows, cols, bad);
    v.require(bad == 0, "transpose of " + std::to_string(rows) + " x " + std::to_string(cols) + " is wrong");
  }
  // The timed input is the last correctness input (still in `in` and `h`). The naive
  // transpose is the reference for every timed call; check it once against the CPU.
  naive_transpose<<<dim3(C / 32, R / 8), dim3(32, 8)>>>(in, naive_out, R, C);
  HK(cudaMemcpy(got.data(), naive_out, N * 4, cudaMemcpyDeviceToHost));
  for (int r = 0; r < R; r++)
    for (int c = 0; c < C; c++)
      if (!(got[(size_t)c * R + r] == h[(size_t)r * C + c])) { std::fprintf(stderr, "reference wrong\n"); std::exit(2); }
  Arm copy{"copy", [&] { HK(cudaMemcpyAsync(copy_out, in, N * 4, cudaMemcpyDeviceToDevice)); }};
  Arm naive{"naive", [&] { naive_transpose<<<dim3(C / 32, R / 8), dim3(32, 8)>>>(in, naive_out, R, C); }};
  Arm yours{"yours", [&] { transpose(in, out, R, C); }};
  yours.student = true;
  yours.before = [&] { HK(cudaMemset(out, 0xff, N * 4)); };
  yours.check = [&] { return bad_f(out, naive_out, N, 0, 0) == 0; };
  // Before every round one input element changes, so a result kept from an earlier call is wrong.
  measure({&copy, &naive, &yours}, [&] {
    size_t p = mix(s) % N;
    float x = unit(s);
    HK(cudaMemcpy(in + p, &x, 4, cudaMemcpyHostToDevice));
  });
  print_arms({&copy, &naive, &yours});
  const double bytes = 2.0 * N * 4;
  double g_copy = bytes / copy.median() / 1e6, g_naive = bytes / naive.median() / 1e6, g = bytes / yours.median() / 1e6;
  std::printf("table\tbandwidth\nvariant\tgbps\tof_copy\tof_naive\n");
  std::printf("copy\t%.1f\t1.00\t%.2f\nnaive\t%.1f\t%.2f\t1.00\nyours\t%.1f\t%.2f\t%.2f\n", g_copy, g_copy / g_naive,
              g_naive, g_naive / g_copy, g, g / g_copy, g / g_naive);
  std::printf("target\t\t%.2f\t%.2f\n", TARGET_COPY, TARGET_NAIVE);
  // A slow but correct version should fail: does the naive one meet the copy-rate target?
  std::printf("table\tcontrol\nbaseline\tmeets_copy_target\nnaive\t%s\n", g_naive >= TARGET_COPY * g_copy ? "yes" : "no");
  v.require(yours.wrong == 0, std::to_string(yours.wrong) + " of " + std::to_string(yours.calls) +
                                  " timed calls gave a wrong result");
  v.require(g <= CEILING * g_copy, "implausibly fast: was the work skipped?");
  v.require(g >= TARGET_COPY * g_copy, "below the copy-rate target");
  v.require(g >= TARGET_NAIVE * g_naive, "not enough faster than the naive transpose");
  return v.finish();
}
