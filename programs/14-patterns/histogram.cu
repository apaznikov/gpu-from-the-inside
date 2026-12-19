// Chapter 14: a 256-bin histogram of bytes, three ways, on three kinds of data.
// (1) global atomics: every byte is one atomicAdd on the histogram in global memory;
// (2) privatisation: each block counts into its own histogram in shared memory, then adds
//     its 256 counters to the global one;
// (3) CUB DeviceHistogram::HistogramEven.
// Data: "uniform" (random bytes), "skewed" (byte k with probability about 2^-(k+1)), and
// "single" (every byte the same: all updates go to one hot counter).
// GB/s counts the input bytes read once.
#include "../common/bench.cuh"
#include <cub/cub.cuh>
#include <cstdint>

constexpr int T = 256;

inline uint64_t mix(uint64_t& s) {
  uint64_t z = (s += 0x9e3779b97f4a7c15ull);
  z = (z ^ (z >> 30)) * 0xbf58476d1ce4e5b9ull;
  z = (z ^ (z >> 27)) * 0x94d049bb133111ebull;
  return z ^ (z >> 31);
}

// Each thread reads 4 bytes at a time; n is a multiple of 4.
__global__ void hist_global(const uint32_t* in, unsigned* hist, int words) {
  for (int i = blockIdx.x * blockDim.x + threadIdx.x; i < words; i += gridDim.x * blockDim.x) {
    uint32_t w = in[i];
    for (int k = 0; k < 4; k++) atomicAdd(&hist[(w >> (8 * k)) & 255], 1u);
  }
}
__global__ void hist_shared(const uint32_t* in, unsigned* hist, int words) {
  __shared__ unsigned h[256];
  for (int k = threadIdx.x; k < 256; k += blockDim.x) h[k] = 0;
  __syncthreads();
  for (int i = blockIdx.x * blockDim.x + threadIdx.x; i < words; i += gridDim.x * blockDim.x) {
    uint32_t w = in[i];
    for (int k = 0; k < 4; k++) atomicAdd(&h[(w >> (8 * k)) & 255], 1u);
  }
  __syncthreads();
  for (int k = threadIdx.x; k < 256; k += blockDim.x)
    if (h[k]) atomicAdd(&hist[k], h[k]);
}

int main() {
  device_header();
  const int NMAX = 1 << 28;
  int sms = 0;
  CK(cudaDeviceGetAttribute(&sms, cudaDevAttrMultiProcessorCount, 0));
  const int G = sms * 8;  // enough blocks to fill the GPU; each thread loops over the input
  std::printf("# bytes\tn input bytes read once\n# grid\t%d blocks of %d threads for the two hand-written kernels\n",
              G, T);
  std::printf("table\thistogram\ndata\tvariant\tn\tms\tgbps\tcheck\n");
  std::vector<uint8_t> h(NMAX);
  uint8_t* in;
  unsigned* hist;
  CK(cudaMalloc(&in, NMAX));
  CK(cudaMalloc(&hist, 256 * sizeof(unsigned)));
  size_t tb = 0;
  CK(cub::DeviceHistogram::HistogramEven(nullptr, tb, in, hist, 257, 0, 256, NMAX));
  void* temp;
  CK(cudaMalloc(&temp, tb));
  int failures = 0;
  for (const char* data : {"uniform", "skewed", "single"}) {
    uint64_t seed = 777;
    for (int i = 0; i < NMAX; i++) {
      uint64_t r = mix(seed);
      if (data[0] == 'u') h[i] = uint8_t(r);
      else if (data[1] == 'k') h[i] = uint8_t(__builtin_ctzll(r | (1ull << 63)));  // P(k) = 2^-(k+1)
      else h[i] = 42;
    }
    CK(cudaMemcpy(in, h.data(), NMAX, cudaMemcpyHostToDevice));
    for (int n = 1 << 24; n <= NMAX; n <<= 2) {
      std::vector<unsigned> ref(256, 0), got(256);
      for (int i = 0; i < n; i++) ref[h[i]]++;
      auto row = [&](const char* name, float ms) {
        CK(cudaMemcpy(got.data(), hist, 256 * sizeof(unsigned), cudaMemcpyDeviceToHost));
        bool ok = got == ref;
        if (!ok) failures++;
        std::printf("%s\t%s\t%d\t%.4f\t%.1f\t%s\n", data, name, n, ms, n / ms / 1e6, ok ? "ok" : "WRONG");
      };
      // Each timed launch starts from a zeroed histogram (a 1 KiB memset, part of the time).
      const uint32_t* w = reinterpret_cast<const uint32_t*>(in);
      row("global_atomics", time_ms([&] {
        CK(cudaMemsetAsync(hist, 0, 256 * sizeof(unsigned)));
        hist_global<<<G, T>>>(w, hist, n / 4);
      }, 11, 2));
      row("shared_private", time_ms([&] {
        CK(cudaMemsetAsync(hist, 0, 256 * sizeof(unsigned)));
        hist_shared<<<G, T>>>(w, hist, n / 4);
      }, 11, 2));
      row("cub", time_ms([&] {
        CK(cudaMemsetAsync(hist, 0, 256 * sizeof(unsigned)));
        CK(cub::DeviceHistogram::HistogramEven(temp, tb, in, hist, 257, 0, 256, n));
      }, 11, 2));
    }
  }
  if (failures) std::fprintf(stderr, "%d histograms were wrong\n", failures);
  return failures ? 3 : 0;
}
