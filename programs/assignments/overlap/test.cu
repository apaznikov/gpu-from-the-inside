// Test and benchmark for the stream-overlap assignment. Do not edit; edit overlap.cu.
#include "../common/harness.cuh"

constexpr int ITERS = 2000;  // the kernel takes about as long as one chunk's copy (chapter 10)
__global__ void work(float* d, int n, int iters) {
  int i = blockIdx.x * blockDim.x + threadIdx.x;
  if (i < n) { float x = d[i]; for (int k = 0; k < iters; k++) x = fmaf(x, 0.999f, 0.001f); d[i] = x; }
}

#ifndef STUDENT
#define STUDENT "overlap.cu"
#endif
#include STUDENT

constexpr double TARGET = 0.75;  // of the one-stream time

// The one-stream version the target is measured against.
void serial(float* host, float* dev, int n, int chunks) {
  const int cn = n / chunks;
  for (int k = 0; k < chunks; k++) {
    float *d = dev + (size_t)k * cn, *h = host + (size_t)k * cn;
    CK(cudaMemcpyAsync(d, h, cn * 4, cudaMemcpyHostToDevice, 0));
    work<<<(cn + 255) / 256, 256, 0, 0>>>(d, cn, ITERS);
    CK(cudaMemcpyAsync(h, d, cn * 4, cudaMemcpyDeviceToHost, 0));
  }
  CK(cudaDeviceSynchronize());
}

int main() {
  device_header();
  Verdict v;
  const int N = 1 << 24, CH = 8;
  float *host, *dev;
  CK(cudaMallocHost(&host, size_t(N) * 4));
  CK(cudaMalloc(&dev, size_t(N) * 4));
  // Correctness: every element must equal the CPU's result.
  // Element i starts at (i % 1000) / 1000, so there are 1000 distinct results to compute.
  std::vector<float> expect(1000);
  for (int j = 0; j < 1000; j++) {
    float x = float(j) / 1000.f;
    for (int k = 0; k < ITERS; k++) x = std::fmaf(x, 0.999f, 0.001f);
    expect[j] = x;
  }
  for (int i = 0; i < N; i++) host[i] = float(i % 1000) / 1000.f;
  CK(cudaMemset(dev, 0, size_t(N) * 4));
  process(host, dev, N, CH);
  SOFT(v, cudaGetLastError());
  SOFT(v, cudaDeviceSynchronize());
  long bad = 0;
  for (int i = 0; i < N; i++) bad += host[i] != expect[i % 1000];
  std::printf("table\tcorrectness\nn\tchunks\twrong_elements\n%d\t%d\t%ld\n", N, CH, bad);
  v.require(bad == 0, "wrong result");
  float ms_serial = time_ms([&] { serial(host, dev, N, CH); }, 7, 1);
  float ms = time_ms([&] { process(host, dev, N, CH); }, 7, 1);
  std::printf("table\ttime\nvariant\tms\tof_one_stream\n");
  std::printf("one_stream\t%.3f\t1.00\nyours\t%.3f\t%.2f\ntarget\t\t%.2f\n", ms_serial, ms, ms / ms_serial, TARGET);
  v.require(ms <= TARGET * ms_serial, "not faster than the target");
  return v.finish();
}
