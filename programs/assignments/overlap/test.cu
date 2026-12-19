// Test and benchmark for the stream-overlap assignment. Do not edit; edit overlap.cu.
#include "../common/harness.cuh"
#include "overlap.h"
using namespace harness;

// Pass when process() takes at most TARGET times the pipeline time the course's formula
// gives for the stage times measured on this GPU (chapter 10).
constexpr double TARGET = 1.2;
constexpr double FLOOR = 0.8;  // below this fraction of the busiest stage's total the work was not done

__global__ void work(float* d, int n, int iters) {
  int i = blockIdx.x * blockDim.x + threadIdx.x;
  if (i < n) { float x = d[i]; for (int k = 0; k < iters; k++) x = fmaf(x, 0.999f, 0.001f); d[i] = x; }
}
void launch_work(float* d, int n, int iters, cudaStream_t s) { work<<<(n + 255) / 256, 256, 0, s>>>(d, n, iters); }

// The one-stream version, for comparison.
void serial(float* host, float* dev, int n, int chunks, int iters) {
  const int cn = n / chunks;
  for (int k = 0; k < chunks; k++) {
    float *d = dev + (size_t)k * cn, *h = host + (size_t)k * cn;
    HK(cudaMemcpyAsync(d, h, cn * 4, cudaMemcpyHostToDevice, 0));
    launch_work(d, cn, iters, 0);
    HK(cudaMemcpyAsync(h, d, cn * 4, cudaMemcpyDeviceToHost, 0));
  }
  HK(cudaDeviceSynchronize());
}

int main() {
  device_header();
  uint64_t s = seed();
  Verdict v;
  const int N = 1 << 24, CH = 8, CN = N / CH;
  float *host, *host2, *dev, *dev2;
  HK(cudaMallocHost(&host, size_t(N) * 4));
  HK(cudaMallocHost(&host2, size_t(N) * 4));
  HK(cudaMalloc(&dev, size_t(N) * 4));
  HK(cudaMalloc(&dev2, size_t(N) * 4));
  // Stage times of one chunk on this GPU: copy in (h), kernel (k), copy out (d).
  auto median_of = [&](const std::function<void()>& f) {
    std::vector<float> t;
    for (int i = 0; i < 9; i++) t.push_back(sync_ms(f));
    std::sort(t.begin(), t.end());
    return double(t[4]);
  };
  double h = median_of([&] { HK(cudaMemcpyAsync(dev, host, CN * 4, cudaMemcpyHostToDevice)); });
  double d = median_of([&] { HK(cudaMemcpyAsync(host, dev, CN * 4, cudaMemcpyDeviceToHost)); });
  double k256 = median_of([&] { launch_work(dev, CN, 256, 0); });
  const int ITERS = std::max(16, int(256 * h / k256 + 0.5));  // a kernel about as long as one copy in
  double k = median_of([&] { launch_work(dev, CN, ITERS, 0); });
  int engines = 0;
  HK(cudaDeviceGetAttribute(&engines, cudaDevAttrAsyncEngineCount, 0));
  // The course's pipeline formula. With two or more copy engines the copies in and out run at
  // the same time as each other and as the kernels; with one, the copies take turns.
  double serial_model = CH * (h + k + d);
  double pipe = engines >= 2 ? h + k + d + (CH - 1) * std::max({h, k, d})
                             : std::max(CH * (h + d) + k, h + CH * k + d);
  double target_ms = TARGET * pipe, floor_ms = FLOOR * CH * std::max({h, k, d});
  std::printf("# chunks\t%d of %d floats\n# copy_engines\t%d\n# iters\t%d\n", CH, CN, engines, ITERS);
  std::printf("table\tstages\nstage\tms\ncopy_in_h\t%.4f\nkernel_k\t%.4f\ncopy_out_d\t%.4f\n", h, k, d);
  std::printf("table\tmodel\nquantity\tms\none_stream\t%.3f\npipeline\t%.3f\ntarget\t%.3f\nimplausible_below\t%.3f\n",
              serial_model, pipe, target_ms, floor_ms);
  if (target_ms >= 0.9 * serial_model)
    std::printf("# note\tthe target does not separate overlap from one stream on this GPU\n");
  // Expected results: element i starts at ((i + shift) % 1000) / 1000.
  std::vector<float> expect(1000);
  for (int j = 0; j < 1000; j++) {
    float x = float(j) / 1000.f;
    for (int it = 0; it < ITERS; it++) x = std::fmaf(x, 0.999f, 0.001f);
    expect[j] = x;
  }
  auto fill = [&](float* buf, int shift) { for (int i = 0; i < N; i++) buf[i] = float((i + shift) % 1000) / 1000.f; };
  auto wrong = [&](const float* buf, int shift) {
    long bad = 0;
    for (int i = 0; i < N; i++) bad += buf[i] != expect[(i + shift) % 1000];
    return bad;
  };
  int shift = int(mix(s) % 1000);
  fill(host, shift);
  HK(cudaMemset(dev, 0, size_t(N) * 4));
  HK(cudaDeviceSynchronize());  // the harness's memset is finished before the student's code runs, on any stream
  stage() = 1;
  process(host, dev, N, CH, ITERS);
  SOFT(v, cudaGetLastError());
  SOFT(v, cudaDeviceSynchronize());
  long bad = wrong(host, shift);
  std::printf("table\tcorrectness\nn\tchunks\twrong_elements\n%d\t%d\t%ld\n", N, CH, bad);
  v.require(bad == 0, "wrong result");
  // Timed rounds: each arm works on its own buffers, refilled before every call from a
  // new shift, and checked after it.
  Arm one{"one_stream", [&] { serial(host2, dev2, N, CH, ITERS); }};
  one.before = [&] { fill(host2, shift); };
  one.check = [&] { return wrong(host2, shift) == 0; };
  Arm yours{"yours", [&] { process(host, dev, N, CH, ITERS); }};
  yours.student = true;
  yours.before = [&] { fill(host, shift); HK(cudaMemset(dev, 0, size_t(N) * 4)); };
  yours.check = [&] { return wrong(host, shift) == 0; };
  measure({&one, &yours}, [&] { shift = int(mix(s) % 1000); });
  print_arms({&one, &yours});
  double ms = yours.median();
  std::printf("table\ttime\nvariant\tms\tof_pipeline\tof_one_stream\n");
  std::printf("one_stream\t%.3f\t%.2f\t1.00\nyours\t%.3f\t%.2f\t%.2f\ntarget\t%.3f\t%.2f\t\n", one.median(),
              one.median() / pipe, ms, ms / pipe, ms / one.median(), target_ms, TARGET);
  v.require(one.wrong == 0, "the harness's own one-stream version gave a wrong result");
  v.require(yours.wrong == 0, std::to_string(yours.wrong) + " of " + std::to_string(yours.calls) +
                                  " timed calls gave a wrong result");
  v.require(ms >= floor_ms, "implausibly fast: was the work skipped?");
  v.require(ms <= target_ms, "slower than the target");
  return v.finish();
}
