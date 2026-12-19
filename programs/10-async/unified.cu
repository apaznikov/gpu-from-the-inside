// Chapter 10, unified memory: the saxpy of chapter 1 on 2^26 floats (x and y, 256 MiB
// each) with the data starting in host memory and the result read back on the host.
// explicit:       cudaMalloc and cudaMemcpy from pinned host buffers, kernel, copy y back;
// managed_fault:  cudaMallocManaged, written by the CPU, the kernel touches it first and
//                 the pages migrate on demand (page faults);
// managed_prefetch: the same, with cudaMemPrefetchAsync to the GPU before the kernel and
//                 back to the CPU after it;
// managed_gpu_first: managed memory never touched by the CPU before the kernel, so its
//                 pages are created on the GPU (no migration in); initialised by a kernel.
// Each variant is timed end to end (data in, kernel, result readable by the CPU) and the
// kernel alone; medians of 5 runs, each starting with the data on the host again.
#include "../common/bench.cuh"
#include <chrono>
#include <cstring>

__global__ void saxpy(int n, float a, const float* x, float* y) {
  int i = blockIdx.x * blockDim.x + threadIdx.x;
  if (i < n) y[i] = a * x[i] + y[i];
}
__global__ void init(int n, float* x, float* y) {
  int i = blockIdx.x * blockDim.x + threadIdx.x;
  if (i < n) { x[i] = float(i % 1000); y[i] = 1.f; }
}

int main() {
  device_header();
  const int N = 1 << 26;
  const size_t bytes = size_t(N) * 4;
  int cma = 0, dev = 0;
  CK(cudaDeviceGetAttribute(&cma, cudaDevAttrConcurrentManagedAccess, dev));
  std::printf("# n\t%d floats per array\n# concurrent_managed_access\t%d\n", N, cma);
  cudaEvent_t k0, k1;
  CK(cudaEventCreate(&k0));
  CK(cudaEventCreate(&k1));
  int failures = 0;
  // y = 2 * x + 1 with x[i] = i % 1000: exact in float.
  auto host_init = [&](float* x, float* y) {
    for (int i = 0; i < N; i++) { x[i] = float(i % 1000); y[i] = 1.f; }
  };
  auto host_check = [&](const float* y) {
    double bad = 0;
    for (int i = 0; i < N; i++) bad += y[i] != 2.f * float(i % 1000) + 1.f;
    return bad == 0;
  };
  std::printf("table\tunified\nvariant\ttotal_ms\tkernel_ms\tcheck\n");
  auto report = [&](const char* name, std::vector<double>& tot, std::vector<float>& ker, bool ok) {
    std::sort(tot.begin(), tot.end());
    std::sort(ker.begin(), ker.end());
    failures += !ok;
    std::printf("%s\t%.3f\t%.3f\t%s\n", name, tot[tot.size() / 2], ker[ker.size() / 2], ok ? "ok" : "WRONG");
  };
  auto kernel = [&](const float* x, float* y) {
    CK(cudaEventRecord(k0));
    saxpy<<<N / 256, 256>>>(N, 2.f, x, y);
    CK(cudaEventRecord(k1));
  };
  auto kernel_ms = [&] { float ms; CK(cudaEventElapsedTime(&ms, k0, k1)); return ms; };
  using clk = std::chrono::steady_clock;
  auto since = [](clk::time_point t0) { return std::chrono::duration<double, std::milli>(clk::now() - t0).count(); };
  {
    float *hx, *hy, *x, *y;
    CK(cudaMallocHost(&hx, bytes)); CK(cudaMallocHost(&hy, bytes));
    CK(cudaMalloc(&x, bytes)); CK(cudaMalloc(&y, bytes));
    std::vector<double> tot;
    std::vector<float> ker;
    bool ok = true;
    for (int rep = 0; rep < 6; rep++) {  // the first run is a warm-up
      host_init(hx, hy);
      auto t0 = clk::now();
      CK(cudaMemcpy(x, hx, bytes, cudaMemcpyHostToDevice));
      CK(cudaMemcpy(y, hy, bytes, cudaMemcpyHostToDevice));
      kernel(x, y);
      CK(cudaMemcpy(hy, y, bytes, cudaMemcpyDeviceToHost));
      double t = since(t0);
      ok = ok && host_check(hy);
      if (rep) { tot.push_back(t); ker.push_back(kernel_ms()); }
    }
    report("explicit_pinned_copies", tot, ker, ok);
    CK(cudaFreeHost(hx)); CK(cudaFreeHost(hy)); CK(cudaFree(x)); CK(cudaFree(y));
  }
  for (int prefetch = 0; prefetch <= 1; prefetch++) {
    std::vector<double> tot;
    std::vector<float> ker;
    bool ok = true;
    for (int rep = 0; rep < 6; rep++) {
      float *x, *y;
      CK(cudaMallocManaged(&x, bytes)); CK(cudaMallocManaged(&y, bytes));
      host_init(x, y);  // the pages are created on the host
      auto t0 = clk::now();
      if (prefetch) { CK(cudaMemPrefetchAsync(x, bytes, dev)); CK(cudaMemPrefetchAsync(y, bytes, dev)); }
      kernel(x, y);
      if (prefetch) CK(cudaMemPrefetchAsync(y, bytes, cudaCpuDeviceId));
      CK(cudaDeviceSynchronize());
      volatile float touch = 0;
      for (size_t i = 0; i < size_t(N); i += 1024) touch = touch + y[i];  // the CPU reads every 4 KiB page of y
      double t = since(t0);
      ok = ok && host_check(y);
      if (rep) { tot.push_back(t); ker.push_back(kernel_ms()); }
      CK(cudaFree(x)); CK(cudaFree(y));
    }
    report(prefetch ? "managed_prefetch" : "managed_fault", tot, ker, ok);
  }
  {
    std::vector<double> tot;
    std::vector<float> ker;
    bool ok = true;
    for (int rep = 0; rep < 6; rep++) {
      float *x, *y;
      CK(cudaMallocManaged(&x, bytes)); CK(cudaMallocManaged(&y, bytes));
      auto t0 = clk::now();
      init<<<N / 256, 256>>>(N, x, y);  // first touch on the GPU
      kernel(x, y);
      CK(cudaDeviceSynchronize());
      volatile float touch = 0;
      for (size_t i = 0; i < size_t(N); i += 1024) touch = touch + y[i];
      double t = since(t0);
      ok = ok && host_check(y);
      if (rep) { tot.push_back(t); ker.push_back(kernel_ms()); }
      CK(cudaFree(x)); CK(cudaFree(y));
    }
    report("managed_gpu_first_touch", tot, ker, ok);
  }
  if (failures) std::fprintf(stderr, "%d results were wrong\n", failures);
  return failures ? 3 : 0;
}
