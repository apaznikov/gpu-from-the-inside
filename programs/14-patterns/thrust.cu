// Chapter 14: one line of Thrust each, beside hand-written code.
// sort: thrust::sort of 2^24 random 32-bit keys.
// reduce: thrust::reduce of the 2^25 floats of chapter 5 against that chapter's kernels,
// which are included from 05-reduction/reduce.cu unchanged (its main is renamed here).
// The chapter-5 record times one pass, which leaves one partial sum per block; the
// "two passes" row adds a second launch that reduces the partials to one number, as
// thrust::reduce does. thrust::reduce also returns the sum to the host and allocates its
// temporary storage on every call, and both are inside its time.
#include <thrust/sort.h>
#include <thrust/reduce.h>
#include <thrust/execution_policy.h>
#include <cstdint>
#include "../common/bench.cuh"
#define main chapter5_main
#include "../05-reduction/reduce.cu"
#undef main

inline uint64_t mix(uint64_t& s) {
  uint64_t z = (s += 0x9e3779b97f4a7c15ull);
  z = (z ^ (z >> 30)) * 0xbf58476d1ce4e5b9ull;
  z = (z ^ (z >> 27)) * 0x94d049bb133111ebull;
  return z ^ (z >> 31);
}

int main() {
  device_header();
  int failures = 0;
  std::printf("table\tthrust\noperation\tvariant\tn\tms\trate\tunit\tcheck\n");
  {  // sort
    const int n = 1 << 24;
    std::vector<uint32_t> h(n), got(n);
    uint64_t seed = 31337;
    for (auto& k : h) k = uint32_t(mix(seed));
    uint32_t *src, *keys;
    CK(cudaMalloc(&src, n * 4));
    CK(cudaMalloc(&keys, n * 4));
    CK(cudaMemcpy(src, h.data(), n * 4, cudaMemcpyHostToDevice));
    cudaEvent_t a, b;
    CK(cudaEventCreate(&a));
    CK(cudaEventCreate(&b));
    std::vector<float> t;
    for (int rep = 0; rep < 13; rep++) {  // a fresh unsorted copy before every sort, outside the timing
      CK(cudaMemcpy(keys, src, n * 4, cudaMemcpyDeviceToDevice));
      CK(cudaEventRecord(a));
      thrust::sort(thrust::device, keys, keys + n);
      CK(cudaEventRecord(b));
      CK(cudaEventSynchronize(b));
      float ms;
      CK(cudaEventElapsedTime(&ms, a, b));
      if (rep >= 2) t.push_back(ms);  // the first two are warm-up
    }
    std::sort(t.begin(), t.end());
    float ms = t[t.size() / 2];
    CK(cudaMemcpy(got.data(), keys, n * 4, cudaMemcpyDeviceToHost));
    std::sort(h.begin(), h.end());
    bool ok = got == h;
    failures += !ok;
    std::printf("sort\tthrust_sort_uint32\t%d\t%.3f\t%.3f\tgkeys_per_s\t%s\n", n, ms, n / ms / 1e6,
                ok ? "ok" : "WRONG");
    CK(cudaFree(src)); CK(cudaFree(keys));
  }
  {  // reduce: the data of chapter 5, 2^25 ones
    const unsigned N = 1u << 25;
    float *in, *out, *sum;
    CK(cudaMalloc(&in, N * 4));
    CK(cudaMalloc(&out, N / B * 4));
    CK(cudaMalloc(&sum, 4));
    std::vector<float> h(N, 1.0f);
    CK(cudaMemcpy(in, h.data(), N * 4, cudaMemcpyHostToDevice));
    int sms = 0;
    CK(cudaDeviceGetAttribute(&sms, cudaDevAttrMultiProcessorCount, 0));
    const unsigned G7 = sms * 8;
    auto partial_sum = [&](unsigned blocks) {
      std::vector<float> o(blocks);
      CK(cudaMemcpy(o.data(), out, blocks * 4, cudaMemcpyDeviceToHost));
      double s = 0;
      for (float v : o) s += v;
      return s;
    };
    auto row = [&](const char* name, float ms, double s) {
      bool ok = s == double(N);
      failures += !ok;
      std::printf("reduce\t%s\t%u\t%.4f\t%.1f\tgbps\t%s\n", name, N, ms, N * 4.0 / ms / 1e6, ok ? "ok" : "WRONG");
    };
    float ms = time_ms([&] { r5<<<N / B / 2, B>>>(in, out); });
    row("ch5_unrolled_last_warp_one_pass", ms, partial_sum(N / B / 2));
    ms = time_ms([&] { r8<<<G7, B>>>(in, out, N); });
    row("ch5_warp_shuffle_one_pass", ms, partial_sum(G7));
    ms = time_ms([&] { r8<<<G7, B>>>(in, out, N); r8<<<1, B>>>(out, sum, G7); });
    float s = 0;
    CK(cudaMemcpy(&s, sum, 4, cudaMemcpyDeviceToHost));
    row("ch5_warp_shuffle_two_passes", ms, s);
    float ts = 0;
    ms = time_ms([&] { ts = thrust::reduce(thrust::device, in, in + N, 0.0f); });
    row("thrust_reduce", ms, ts);
  }
  if (failures) std::fprintf(stderr, "%d results were wrong\n", failures);
  return failures ? 3 : 0;
}
