// Chapter 13, an out-of-bounds write: the bounds check uses <= where it needs <, so the
// thread with i == n writes one float past the end of the buffer. The buffer is the only
// allocation of the program and the stray write lands in the unused rest of the
// allocation's page, so the program usually runs to the end and prints a correct result.
// compute-sanitizer --tool memcheck reports the write.
#include "../common/bench.cuh"

__global__ void scale(float* a, int n) {
  int i = blockIdx.x * blockDim.x + threadIdx.x;
  if (i <= n) a[i] = 2.f * i;  // BUG: should be i < n
}

int main() {
  device_header();
  const int n = 1000;
  float* a;
  CK(cudaMalloc(&a, n * sizeof(float)));
  scale<<<(n + 255) / 256, 256>>>(a, n);
  CK(cudaDeviceSynchronize());
  std::vector<float> h(n);
  CK(cudaMemcpy(h.data(), a, n * sizeof(float), cudaMemcpyDeviceToHost));
  int bad = 0;
  for (int i = 0; i < n; i++) bad += h[i] != 2.f * i;
  std::printf("table\tresult\nn\twrong_elements\n%d\t%d\n", n, bad);
  CK(cudaFree(a));
  return 0;
}
