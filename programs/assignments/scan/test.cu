// Test and benchmark for the scan assignment. Do not edit; edit scan.cu.
#include "../common/harness.cuh"
#include "scan.h"
#include <cub/cub.cuh>
using namespace harness;

constexpr double TARGET = 0.3;   // of CUB's speed at n = 2^24
constexpr double CEILING = 1.2;  // above this fraction of CUB's speed the work was not done

int main() {
  device_header();
  uint64_t s = seed();
  Verdict v;
  const int NT = 1 << 24, NMAX = NT + 3;
  int *in, *out, *ref;
  void* scratch;
  HK(cudaMalloc(&in, size_t(NMAX) * 4));
  HK(cudaMalloc(&out, size_t(NMAX) * 4));
  HK(cudaMalloc(&ref, size_t(NMAX) * 4));
  HK(cudaMalloc(&scratch, SCRATCH_BYTES));
  std::vector<int> h(NMAX), got(NMAX);
  for (auto& x : h) x = int(mix(s) & 3);  // 0..3: the largest sum fits in int32
  HK(cudaMemcpy(in, h.data(), size_t(NMAX) * 4, cudaMemcpyHostToDevice));
  std::printf("table\tcorrectness\nn\twrong_elements\n");
  for (int n : {1, 31, 1024, 1025, 1 << 20, NMAX, NT}) {  // the timed size last
    HK(cudaMemset(out, 0xff, size_t(NMAX) * 4));  // -1 everywhere: an element never written fails
    HK(cudaDeviceSynchronize());  // the harness's memset is finished before the student's code runs, on any stream
    stage() = 1;
    inclusive_scan(in, out, n, scratch);
    SOFT(v, cudaGetLastError());
    SOFT(v, cudaDeviceSynchronize());
    HK(cudaMemcpy(got.data(), out, size_t(n) * 4, cudaMemcpyDeviceToHost));
    long bad = 0, acc = 0;
    for (int i = 0; i < n; i++) bad += got[i] != (acc += h[i]);
    std::printf("%d\t%ld\n", n, bad);
    v.require(bad == 0, "wrong scan for n = " + std::to_string(n));
  }
  size_t tb = 0;
  HK(cub::DeviceScan::InclusiveSum(nullptr, tb, in, ref, NT));
  void* temp;
  HK(cudaMalloc(&temp, tb));
  // CUB is the reference for every timed call; check it once against the CPU.
  HK(cub::DeviceScan::InclusiveSum(temp, tb, in, ref, NT));
  HK(cudaMemcpy(got.data(), ref, size_t(NT) * 4, cudaMemcpyDeviceToHost));
  long acc = 0;
  for (int i = 0; i < NT; i++)
    if (got[i] != (acc += h[i])) { std::fprintf(stderr, "CUB reference wrong\n"); std::exit(2); }
  Arm cub_arm{"cub", [&] { HK(cub::DeviceScan::InclusiveSum(temp, tb, in, ref, NT)); }};
  Arm yours{"yours", [&] { inclusive_scan(in, out, NT, scratch); }};
  yours.student = true;
  yours.before = [&] { HK(cudaMemset(out, 0xff, size_t(NT) * 4)); };
  yours.check = [&] { return bad_i(out, ref, NT) == 0; };
  // Before every round one input element changes, which changes every sum after it.
  measure({&cub_arm, &yours}, [&] {
    size_t p = mix(s) % NT;
    int x = 1 + int(mix(s) % 3);
    x = x == h[p] ? (x % 3) + 1 : x;  // a different value from the one there
    h[p] = x;
    HK(cudaMemcpy(in + p, &x, 4, cudaMemcpyHostToDevice));
  });
  print_arms({&cub_arm, &yours});
  const double bytes = 2.0 * NT * 4;
  double ratio = cub_arm.median() / yours.median();
  std::printf("table\tspeed\nvariant\tgbps\tof_cub\n");
  std::printf("cub\t%.1f\t1.00\nyours\t%.1f\t%.2f\ntarget\t\t%.2f\n", bytes / cub_arm.median() / 1e6,
              bytes / yours.median() / 1e6, ratio, TARGET);
  v.require(yours.wrong == 0, std::to_string(yours.wrong) + " of " + std::to_string(yours.calls) +
                                  " timed calls gave a wrong result");
  v.require(ratio <= CEILING, "implausibly fast: was the work skipped?");
  v.require(ratio >= TARGET, "below the speed target");
  return v.finish();
}
