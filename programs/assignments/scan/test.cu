// Test and benchmark for the scan assignment. Do not edit; edit scan.cu.
#include "../common/harness.cuh"
#include <cub/cub.cuh>
#ifndef STUDENT
#define STUDENT "scan.cu"
#endif
#include STUDENT

constexpr double TARGET = 0.3;  // of CUB's speed at n = 2^24

int main() {
  device_header();
  Verdict v;
  const int NMAX = 1 << 24;
  int *in, *out;
  void* scratch;
  CK(cudaMalloc(&in, size_t(NMAX + 3) * 4));
  CK(cudaMalloc(&out, size_t(NMAX + 3) * 4));
  CK(cudaMalloc(&scratch, SCRATCH_BYTES));
  std::vector<int> h(NMAX + 3), got(NMAX + 3);
  uint64_t seed = 4;
  for (auto& x : h) x = int(mix(seed) & 3);  // 0..3: the largest sum fits in int32
  CK(cudaMemcpy(in, h.data(), size_t(NMAX + 3) * 4, cudaMemcpyHostToDevice));
  std::printf("table\tcorrectness\nn\twrong_elements\n");
  for (int n : {1, 31, 1024, 1025, 1 << 20, NMAX + 3}) {
    CK(cudaMemset(out, 0xff, size_t(n) * 4));  // -1 everywhere: an element never written fails
    inclusive_scan(in, out, n, scratch);
    SOFT(v, cudaGetLastError());
    SOFT(v, cudaDeviceSynchronize());
    CK(cudaMemcpy(got.data(), out, size_t(n) * 4, cudaMemcpyDeviceToHost));
    long bad = 0, acc = 0;
    for (int i = 0; i < n; i++) bad += got[i] != (acc += h[i]);
    std::printf("%d\t%ld\n", n, bad);
    v.require(bad == 0, "wrong scan for n = " + std::to_string(n));
  }
  size_t tb = 0;
  CK(cub::DeviceScan::InclusiveSum(nullptr, tb, in, out, NMAX));
  void* temp;
  CK(cudaMalloc(&temp, tb));
  float ms_cub = time_ms([&] { CK(cub::DeviceScan::InclusiveSum(temp, tb, in, out, NMAX)); });
  float ms = time_ms([&] { inclusive_scan(in, out, NMAX, scratch); });
  const double bytes = 2.0 * NMAX * 4;
  std::printf("table\tspeed\nvariant\tms\tgbps\tof_cub\n");
  std::printf("cub\t%.4f\t%.1f\t1.00\n", ms_cub, bytes / ms_cub / 1e6);
  std::printf("yours\t%.4f\t%.1f\t%.2f\ntarget\t\t\t%.2f\n", ms, bytes / ms / 1e6, ms_cub / ms, TARGET);
  v.require(ms_cub / ms >= TARGET, "below the speed target");
  return v.finish();
}
