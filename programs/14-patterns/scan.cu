// Chapter 14: inclusive prefix sum (scan) of int32 and float, three ways.
// (1) Hillis-Steele: one kernel launch per step, log2(n) passes over global memory.
// (2) Work-efficient: each block scans a tile of 1024 elements (a serial scan of 4 per
//     thread, then a warp-shuffle scan of the thread totals), writes the tile's total, the
//     totals are scanned the same way, and a last pass adds each tile's offset.
// (3) CUB DeviceScan::InclusiveSum.
// GB/s counts the bytes a scan cannot avoid: the input read once and the output written once.
#include "../common/bench.cuh"
#include <cub/cub.cuh>
#include <cmath>
#include <cstdint>
#include <type_traits>

constexpr int T = 256, ITEMS = 4, TILE = T * ITEMS;

// Deterministic data: a seeded integer generator, the same on every machine.
inline uint64_t mix(uint64_t& s) {
  uint64_t z = (s += 0x9e3779b97f4a7c15ull);
  z = (z ^ (z >> 30)) * 0xbf58476d1ce4e5b9ull;
  z = (z ^ (z >> 27)) * 0x94d049bb133111ebull;
  return z ^ (z >> 31);
}

template <class V>
__global__ void hs_step(const V* in, V* out, int n, int d) {  // one Hillis-Steele step
  int i = blockIdx.x * blockDim.x + threadIdx.x;
  if (i < n) out[i] = i >= d ? in[i] + in[i - d] : in[i];
}

template <class V>
__device__ V warp_inclusive(V x) {
  int lane = threadIdx.x & 31;
  for (int o = 1; o < 32; o <<= 1) {
    V y = __shfl_up_sync(0xffffffffu, x, o);
    if (lane >= o) x += y;
  }
  return x;
}

template <class V>
__global__ void scan_tile(const V* in, V* out, V* sums, int n) {
  __shared__ V s[TILE + TILE / 32];  // one pad slot per 32 elements against bank conflicts
  __shared__ V wsum[T / 32];
  int base = blockIdx.x * TILE, t = threadIdx.x;
  auto at = [](int k) { return k + k / 32; };
  for (int k = t; k < TILE; k += T) s[at(k)] = base + k < n ? in[base + k] : V(0);
  __syncthreads();
  V x[ITEMS];
  for (int j = 0; j < ITEMS; j++) x[j] = s[at(t * ITEMS + j)];
  for (int j = 1; j < ITEMS; j++) x[j] += x[j - 1];      // serial scan of this thread's items
  V incl = warp_inclusive(x[ITEMS - 1]);                // scan of the thread totals in the warp
  if ((t & 31) == 31) wsum[t / 32] = incl;
  __syncthreads();
  if (t < 32) {
    V w = t < T / 32 ? wsum[t] : V(0);
    w = warp_inclusive(w);                               // scan of the warp totals
    if (t < T / 32) wsum[t] = w;
  }
  __syncthreads();
  V off = incl - x[ITEMS - 1] + (t >= 32 ? wsum[t / 32 - 1] : V(0));
  for (int j = 0; j < ITEMS; j++) s[at(t * ITEMS + j)] = x[j] + off;
  __syncthreads();
  for (int k = t; k < TILE; k += T)
    if (base + k < n) out[base + k] = s[at(k)];
  if (t == T - 1) sums[blockIdx.x] = s[at(TILE - 1)];
}

template <class V>
__global__ void add_offsets(V* out, const V* scanned_sums, int n) {
  int b = blockIdx.x;
  if (b == 0) return;
  V off = scanned_sums[b - 1];
  for (int k = threadIdx.x; k < TILE; k += T)
    if (b * TILE + k < n) out[b * TILE + k] += off;
}

// Scan of n elements; level l of the recursion keeps its tile totals in sums[l].
template <class V>
void scan_blocks(const V* in, V* out, int n, std::vector<V*>& sums, int level = 0) {
  int blocks = (n + TILE - 1) / TILE;
  scan_tile<<<blocks, T>>>(in, out, sums[2 * level], n);
  if (blocks == 1) return;
  scan_blocks(sums[2 * level], sums[2 * level + 1], blocks, sums, level + 1);
  add_offsets<<<blocks, T>>>(out, sums[2 * level + 1], n);
}

template <class V>
void run_type(const char* tname, int& failures) {
  constexpr bool integer = std::is_integral<V>::value;
  const int NMAX = 1 << 26;
  std::vector<V> h(NMAX), got(NMAX);
  std::vector<double> ref(NMAX);
  uint64_t seed = 12345;
  for (int i = 0; i < NMAX; i++) {
    uint64_t r = mix(seed);
    // int32: values 0..3, so the largest sum (3 * 2^26) fits; float: [0, 1), positive.
    h[i] = integer ? V(r & 3) : V((r >> 40) * (1.0 / (1ull << 24)));
  }
  V *in, *out, *a, *b;
  CK(cudaMalloc(&in, NMAX * sizeof(V)));
  CK(cudaMalloc(&out, NMAX * sizeof(V)));
  CK(cudaMalloc(&a, NMAX * sizeof(V)));
  CK(cudaMalloc(&b, NMAX * sizeof(V)));
  CK(cudaMemcpy(in, h.data(), NMAX * sizeof(V), cudaMemcpyHostToDevice));
  std::vector<V*> sums;
  for (int m = (NMAX + TILE - 1) / TILE; ; m = (m + TILE - 1) / TILE) {
    V *s0, *s1;
    CK(cudaMalloc(&s0, m * sizeof(V)));
    CK(cudaMalloc(&s1, m * sizeof(V)));
    sums.push_back(s0);
    sums.push_back(s1);
    if (m == 1) break;
  }
  size_t tb = 0;
  CK(cub::DeviceScan::InclusiveSum(nullptr, tb, in, out, NMAX));
  void* temp;
  CK(cudaMalloc(&temp, tb));
  for (int n = 1 << 16; n <= NMAX; n <<= 2) {
    double acc = 0;
    for (int i = 0; i < n; i++) ref[i] = acc += (double)h[i];
    // Returns the result buffer of the Hillis-Steele ping-pong.
    auto hs = [&]() -> V* {
      const V* src = in;
      V* dst = a;
      for (int d = 1; d < n; d <<= 1) {
        hs_step<<<(n + T - 1) / T, T>>>(src, dst, n, d);
        src = dst;
        dst = dst == a ? b : a;
      }
      return const_cast<V*>(src);
    };
    auto check = [&](const V* res) {
      CK(cudaMemcpy(got.data(), res, n * sizeof(V), cudaMemcpyDeviceToHost));
      double e = 0;
      for (int i = 0; i < n; i++) {
        double d = std::fabs((double)got[i] - ref[i]) / (integer || ref[i] < 1 ? 1 : ref[i]);
        if (std::isnan(d)) { e = d; break; }  // a NaN anywhere fails the check
        if (d > e) e = d;
      }
      return e;
    };
    // Exact for int32; for float a relative error below 1e-4 against a double reference.
    double tol = integer ? 0 : 1e-4;
    auto row = [&](const char* name, float ms, double err) {
      bool ok = err <= tol;
      if (!ok) failures++;
      std::printf("%s\t%s\t%d\t%.4f\t%.1f\t%.2e\t%s\n", tname, name, n, ms, 2.0 * n * sizeof(V) / ms / 1e6, err,
                  ok ? "ok" : "WRONG");
    };
    V* r = nullptr;
    float ms = time_ms([&] { r = hs(); }, 11, 2);
    row("hillis_steele", ms, check(r));
    ms = time_ms([&] { scan_blocks(in, out, n, sums); });
    row("block_scan", ms, check(out));
    CK(cudaMemset(out, 0, n * sizeof(V)));
    ms = time_ms([&] { CK(cub::DeviceScan::InclusiveSum(temp, tb, in, out, n)); });
    row("cub", ms, check(out));
  }
  for (V* p : sums) CK(cudaFree(p));
  CK(cudaFree(temp)); CK(cudaFree(in)); CK(cudaFree(out)); CK(cudaFree(a)); CK(cudaFree(b));
}

int main() {
  device_header();
  std::printf("# bytes\t2 * n * element size (input read once, output written once)\n");
  std::printf("# error\tint32: largest absolute difference; float: largest relative difference to a double scan\n");
  std::printf("table\tscan\ntype\tvariant\tn\tms\tgbps\tmax_err\tcheck\n");
  int failures = 0;
  run_type<int>("int32", failures);
  run_type<float>("float", failures);
  if (failures) std::fprintf(stderr, "%d results were wrong\n", failures);
  return failures ? 3 : 0;
}
