// Shared code of the assignment harnesses (test.cu). The student's file is compiled on its
// own and linked in (build.sh), so nothing here can be changed by it with a macro.
//
// Output: the measurements as tables, then one line "verdict<TAB>PASS" or "verdict<TAB>FAIL",
// with the reasons on standard error. Exit status: 0 PASS, 1 FAIL, 2 the harness could not
// run (no GPU, out of memory, ...) before any student code ran.
//
// What every harness does:
// - the input is drawn from a seed taken from ASSIGN_SEED or from the clock, printed as
//   "# seed", so a run can be repeated but its data are not known in advance;
// - correctness is checked on several sizes, the timed size among them, and only the error
//   is printed, never the expected values;
// - every timed call is checked too: its output buffer is filled with NaN (or -1) first,
//   the input is changed slightly before every round, and the result is compared with the
//   harness's own reference computed on the same input;
// - a timed call is bracketed by cudaDeviceSynchronize, so work on any stream is counted;
// - the student's code and the harness's baselines are timed in alternation, after a
//   warm-up of at least WARM_MS of the student's code, and the spread is printed;
// - a result much faster than the hardware or the library allows fails as "implausibly
//   fast: was the work skipped?".
#pragma once
#include "../../common/bench.cuh"
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <functional>
#include <string>
#include <unistd.h>
#include <vector>

namespace harness {

// 0 before any student code ran, 1 after, 2 when the verdict has been printed. If the
// process ends any other way (exit() in the student's code, a fatal CUDA error), the
// handler below prints a FAIL verdict, or exits 2 if no student code had run yet.
inline int& stage() { static int s = 0; return s; }
inline void at_exit() {
  if (stage() == 2) return;
  std::fflush(stdout);
  if (stage() == 0) {
    std::fprintf(stderr, "the harness could not run\n");
    _exit(2);
  }
  std::printf("verdict\tFAIL\n");
  std::fprintf(stderr, "FAIL: the program ended before the harness finished\n");
  std::fflush(stdout);
  _exit(1);
}
struct Guard { Guard() { std::atexit(at_exit); } };
static Guard guard;

inline uint64_t mix(uint64_t& s) {
  uint64_t z = (s += 0x9e3779b97f4a7c15ull);
  z = (z ^ (z >> 30)) * 0xbf58476d1ce4e5b9ull;
  z = (z ^ (z >> 27)) * 0x94d049bb133111ebull;
  return z ^ (z >> 31);
}
inline float unit(uint64_t& s) { return float((mix(s) >> 40) * (1.0 / (1ull << 24))); }  // [0, 1)

inline uint64_t seed() {
  const char* e = std::getenv("ASSIGN_SEED");
  uint64_t s = e ? std::strtoull(e, nullptr, 10)
                 : (uint64_t)std::chrono::steady_clock::now().time_since_epoch().count() ^ (uint64_t)getpid();
  std::printf("# seed\t%llu\t(set ASSIGN_SEED to this value to repeat the data)\n", (unsigned long long)s);
  return s;
}

#define HK(x) do { cudaError_t e_ = (x); if (e_ != cudaSuccess) { \
  std::fprintf(stderr, "CUDA error %s at %s:%d\n", cudaGetErrorString(e_), __FILE__, __LINE__); std::exit(2); } } while (0)

// Mismatches between got and ref, counted on the GPU; NaN counts as a mismatch.
__global__ void mismatch_f(const float* got, const float* ref, size_t n, float atol, float rtol, unsigned long long* bad) {
  unsigned long long b = 0;
  for (size_t i = blockIdx.x * (size_t)blockDim.x + threadIdx.x; i < n; i += (size_t)gridDim.x * blockDim.x)
    b += !(fabsf(got[i] - ref[i]) <= atol + rtol * fabsf(ref[i]));
  if (b) atomicAdd(bad, b);
}
__global__ void mismatch_i(const int* got, const int* ref, size_t n, unsigned long long* bad) {
  unsigned long long b = 0;
  for (size_t i = blockIdx.x * (size_t)blockDim.x + threadIdx.x; i < n; i += (size_t)gridDim.x * blockDim.x)
    b += got[i] != ref[i];
  if (b) atomicAdd(bad, b);
}
inline unsigned long long* counter() {
  static unsigned long long* c = nullptr;
  if (!c) HK(cudaMalloc(&c, sizeof *c));
  return c;
}
inline unsigned long long fetch(unsigned long long* c) {
  unsigned long long h = 0;
  HK(cudaDeviceSynchronize());
  HK(cudaMemcpy(&h, c, sizeof h, cudaMemcpyDeviceToHost));
  return h;
}
inline unsigned long long bad_f(const float* got, const float* ref, size_t n, float atol, float rtol) {
  HK(cudaMemset(counter(), 0, sizeof(unsigned long long)));
  mismatch_f<<<1024, 256>>>(got, ref, n, atol, rtol, counter());
  return fetch(counter());
}
inline unsigned long long bad_i(const int* got, const int* ref, size_t n) {
  HK(cudaMemset(counter(), 0, sizeof(unsigned long long)));
  mismatch_i<<<1024, 256>>>(got, ref, n, counter());
  return fetch(counter());
}

// One timed call: the device is idle before it, and everything it launched on any stream
// has finished before the end event.
inline float sync_ms(const std::function<void()>& f) {
  static cudaEvent_t a = nullptr, b = nullptr;
  if (!a) { HK(cudaEventCreate(&a)); HK(cudaEventCreate(&b)); }
  HK(cudaDeviceSynchronize());
  HK(cudaEventRecord(a));
  f();
  HK(cudaDeviceSynchronize());
  HK(cudaEventRecord(b));
  HK(cudaEventSynchronize(b));
  float ms = 0;
  HK(cudaEventElapsedTime(&ms, a, b));
  return ms;
}

struct Arm {
  std::string name;
  std::function<void()> run;              // timed
  std::function<void()> before = nullptr; // untimed, before every call (e.g. fill the output with NaN)
  std::function<bool()> check = nullptr;  // untimed, after every round: false = this call's result is wrong
  bool student = false;
  std::vector<float> ms;                  // the timed rounds (warm-up excluded)
  long calls = 0, wrong = 0;
  double median() const { std::vector<float> t = ms; std::sort(t.begin(), t.end()); return t[t.size() / 2]; }
  double spread() const {  // (max - min) / median, in percent
    auto mm = std::minmax_element(ms.begin(), ms.end());
    return 100.0 * (*mm.second - *mm.first) / median();
  }
};

constexpr double WARM_MS = 200;
constexpr int ROUNDS = 9;

// Rounds of: perturb the input (untimed), call every arm once (the order alternates from
// round to round), then run every arm's check. Warm-up rounds continue until the student's
// arm has run for WARM_MS and every arm at least 3 times; then ROUNDS timed rounds follow.
inline void measure(std::vector<Arm*> arms, const std::function<void()>& perturb) {
  auto round = [&](int r, bool keep) {
    perturb();
    for (size_t j = 0; j < arms.size(); j++) {
      Arm& a = *arms[r % 2 ? arms.size() - 1 - j : j];
      if (a.before) a.before();
      if (a.student) stage() = 1;
      float t = sync_ms(a.run);
      a.calls++;
      if (keep) a.ms.push_back(t);
      else a.ms.push_back(-t);  // warm-up, removed below
    }
    for (Arm* a : arms)
      if (a->check && !a->check()) a->wrong++;
  };
  double warm = 0;
  int r = 0;
  for (; r < 500; r++) {
    bool enough = warm >= WARM_MS && r >= 3;
    if (enough) break;
    round(r, false);
    for (Arm* a : arms)
      if (a->student) warm += -a->ms.back();
  }
  for (Arm* a : arms) a->ms.clear();
  for (int k = 0; k < ROUNDS; k++) round(r + k, true);
}

inline void print_arms(const std::vector<Arm*>& arms) {
  std::printf("table\ttiming\narm\tmedian_ms\tmin_ms\tmax_ms\tspread_pct\tcalls\twrong_calls\n");
  for (Arm* a : arms) {
    auto mm = std::minmax_element(a->ms.begin(), a->ms.end());
    std::printf("%s\t%.4f\t%.4f\t%.4f\t%.1f\t%ld\t%ld\n", a->name.c_str(), a->median(), *mm.first, *mm.second,
                a->spread(), a->calls, a->wrong);
  }
}

struct Verdict {
  int failed = 0;
  void require(bool ok, const std::string& what) {
    if (!ok) { failed++; std::fprintf(stderr, "FAIL: %s\n", what.c_str()); }
  }
  int finish() {
    cudaError_t e = cudaDeviceSynchronize();
    require(e == cudaSuccess, std::string("CUDA error ") + cudaGetErrorString(e));
    std::printf("verdict\t%s\n", failed ? "FAIL" : "PASS");
    std::fflush(stdout);
    stage() = 2;
    return failed ? 1 : 0;
  }
};

// A CUDA error right after student code: a FAIL with the reason.
#define SOFT(v, x) do { cudaError_t e_ = (x); if (e_ != cudaSuccess) { \
  (v).require(false, std::string("CUDA error ") + cudaGetErrorString(e_) + " after the student's code"); \
  return (v).finish(); } } while (0)

}  // namespace harness
