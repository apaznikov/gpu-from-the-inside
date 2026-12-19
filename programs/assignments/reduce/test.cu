// Test and benchmark for the reduction assignment. Do not edit; edit reduce.cu.
#include "../common/harness.cuh"
#ifndef STUDENT
#define STUDENT "reduce.cu"
#endif
#include STUDENT

constexpr double TARGET = 0.7;  // read rate as a fraction of the device-to-device copy rate

int main() {
  device_header();
  Verdict v;
  const int NMAX = 1 << 26;
  float *in, *scratch;
  CK(cudaMalloc(&in, size_t(NMAX) * 4));
  CK(cudaMalloc(&scratch, size_t(SCRATCH_FLOATS) * 4));
  std::vector<float> h(NMAX);
  uint64_t seed = 2;
  for (auto& x : h) x = unit(seed);  // [0, 1): no cancellation, so a relative error is meaningful
  CK(cudaMemcpy(in, h.data(), size_t(NMAX) * 4, cudaMemcpyHostToDevice));
  std::printf("table\tcorrectness\nn\tsum\texpected\trel_err\n");
  for (int n : {1, 1000, (1 << 20) + 7, (1 << 25) + 123, NMAX}) {
    double ref = 0;
    for (int i = 0; i < n; i++) ref += h[i];
    CK(cudaMemset(scratch, 0xff, size_t(SCRATCH_FLOATS) * 4));
    float got = reduce_sum(in, n, scratch);
    SOFT(v, cudaGetLastError());
    double e = std::fabs(got - ref) / ref;
    std::printf("%d\t%.6g\t%.6g\t%.2e\n", n, got, ref, e);
    v.require(e <= 1e-4, "wrong sum for n = " + std::to_string(n));  // also fails on NaN
  }
  double copy = copy_gbps();
  float ms = time_ms([&] { reduce_sum(in, NMAX, scratch); });
  double gbps = NMAX * 4.0 / ms / 1e6;
  std::printf("table\tbandwidth\nvariant\tms\tgbps\tof_copy\n");
  std::printf("copy\t\t%.1f\t1.00\nyours\t%.4f\t%.1f\t%.2f\ntarget\t\t\t%.2f\n", copy, ms, gbps, gbps / copy, TARGET);
  v.require(gbps >= TARGET * copy, "below the bandwidth target");
  return v.finish();
}
