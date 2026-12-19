// Test and benchmark for the reduction assignment. Do not edit; edit reduce.cu.
#include "../common/harness.cuh"
#include "reduce.h"
using namespace harness;

constexpr double TARGET = 0.7;   // read rate as a fraction of the device-to-device copy rate
constexpr double CEILING = 1.5;  // above this fraction of the copy rate the work was not done
constexpr double TOL = 1e-4;     // relative error allowed against a double-precision sum

int main() {
  device_header();
  uint64_t s = seed();
  Verdict v;
  const int NMAX = 1 << 26;
  float *in, *scratch, *copy_out;
  HK(cudaMalloc(&in, size_t(NMAX) * 4));
  HK(cudaMalloc(&copy_out, size_t(NMAX) * 4));
  HK(cudaMalloc(&scratch, size_t(SCRATCH_FLOATS) * 4));
  std::vector<float> h(NMAX);
  for (auto& x : h) x = unit(s);  // [0, 1): no cancellation, so a relative error is meaningful
  HK(cudaMemcpy(in, h.data(), size_t(NMAX) * 4, cudaMemcpyHostToDevice));
  std::printf("table\tcorrectness\nn\trel_err\n");
  for (int n : {1, 1000, (1 << 20) + 7, (1 << 25) + 123, NMAX}) {  // the timed size last
    double ref = 0;
    for (int i = 0; i < n; i++) ref += h[i];
    HK(cudaMemset(scratch, 0xff, size_t(SCRATCH_FLOATS) * 4));
    HK(cudaDeviceSynchronize());  // the harness's memset is finished before the student's code runs, on any stream
    stage() = 1;
    float got = reduce_sum(in, n, scratch);
    SOFT(v, cudaGetLastError());
    double e = std::fabs(got - ref) / ref;
    std::printf("%d\t%.2e\n", n, e);
    v.require(e <= TOL, "wrong sum for n = " + std::to_string(n));  // also fails on NaN
  }
  double ref = 0;
  for (int i = 0; i < NMAX; i++) ref += h[i];
  float last = 0;
  Arm copy{"copy", [&] { HK(cudaMemcpyAsync(copy_out, in, size_t(NMAX) * 4, cudaMemcpyDeviceToDevice)); }};
  Arm yours{"yours", [&] { last = reduce_sum(in, NMAX, scratch); }};
  yours.student = true;
  yours.before = [&] { HK(cudaMemset(scratch, 0xff, size_t(SCRATCH_FLOATS) * 4)); last = NAN; };
  yours.check = [&] { return std::fabs(last - ref) / ref <= TOL; };
  // Before every round one input element changes (and the expected sum with it), so a sum
  // kept from an earlier call is wrong.
  measure({&copy, &yours}, [&] {
    size_t p = mix(s) % NMAX;
    float x = 1e5f * (1.f + unit(s));  // shifts the sum by at least 1e5, far above TOL of it
    ref += double(x) - h[p];
    h[p] = x;
    HK(cudaMemcpy(in + p, &x, 4, cudaMemcpyHostToDevice));
  });
  print_arms({&copy, &yours});
  double g_copy = 2.0 * NMAX * 4 / copy.median() / 1e6, g = NMAX * 4.0 / yours.median() / 1e6;
  std::printf("table\tbandwidth\nvariant\tgbps\tof_copy\ncopy\t%.1f\t1.00\nyours\t%.1f\t%.2f\ntarget\t\t%.2f\n", g_copy, g,
              g / g_copy, TARGET);
  v.require(yours.wrong == 0, std::to_string(yours.wrong) + " of " + std::to_string(yours.calls) +
                                  " timed calls gave a wrong sum");
  v.require(g <= CEILING * g_copy, "implausibly fast: was the work skipped?");
  v.require(g >= TARGET * g_copy, "below the bandwidth target");
  return v.finish();
}
