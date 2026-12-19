// Shared helpers for the assignment harnesses: the bandwidth reference, checks, and the verdict.
// A harness prints its measurements as a .tsv-like record, then one line "verdict PASS" or
// "verdict FAIL" with the reasons on standard error, and exits 0 on PASS and 1 on FAIL.
#pragma once
#include "../../common/bench.cuh"
#include <cmath>
#include <cstdint>
#include <string>

inline uint64_t mix(uint64_t& s) {  // a seeded integer generator: the same data everywhere
  uint64_t z = (s += 0x9e3779b97f4a7c15ull);
  z = (z ^ (z >> 30)) * 0xbf58476d1ce4e5b9ull;
  z = (z ^ (z >> 27)) * 0x94d049bb133111ebull;
  return z ^ (z >> 31);
}
inline float unit(uint64_t& s) { return float((mix(s) >> 40) * (1.0 / (1ull << 24))); }  // [0, 1)

// Device-to-device copy rate in GB/s (bytes read plus bytes written), the ceiling for a
// kernel that reads and writes each byte once.
inline double copy_gbps(size_t bytes = size_t(256) << 20) {
  void *a, *b;
  CK(cudaMalloc(&a, bytes));
  CK(cudaMalloc(&b, bytes));
  CK(cudaMemset(a, 0, bytes));
  float ms = time_ms([&] { CK(cudaMemcpyAsync(b, a, bytes, cudaMemcpyDeviceToDevice)); });
  CK(cudaFree(a));
  CK(cudaFree(b));
  return 2.0 * bytes / ms / 1e6;
}

struct Verdict {
  int failed = 0;
  void require(bool ok, const std::string& what) {
    if (!ok) { failed++; std::fprintf(stderr, "FAIL: %s\n", what.c_str()); }
  }
  int finish() {
    // A kernel fault would make every later check meaningless; report it as a failure.
    cudaError_t e = cudaDeviceSynchronize();
    require(e == cudaSuccess, std::string("CUDA error ") + cudaGetErrorString(e));
    std::printf("verdict\t%s\n", failed ? "FAIL" : "PASS");
    return failed ? 1 : 0;
  }
};

// Like CK, but a CUDA error in the student's code is a FAIL with a reason, not a crash.
#define SOFT(v, x) do { cudaError_t e_ = (x); if (e_ != cudaSuccess) { \
  (v).require(false, std::string("CUDA error ") + cudaGetErrorString(e_) + " at " #x); \
  std::printf("verdict\tFAIL\n"); return 1; } } while (0)
