// Test and benchmark for the SGEMM assignment. Do not edit; edit sgemm.cu.
#include "../common/harness.cuh"
#include <cublas_v2.h>
#ifndef STUDENT
#define STUDENT "sgemm.cu"
#endif
#include STUDENT

constexpr double TARGET = 0.25;  // of cuBLAS GFLOP/s at n = 2048

int main() {
  device_header();
  Verdict v;
  cublasHandle_t h;
  if (cublasCreate(&h) != CUBLAS_STATUS_SUCCESS) { std::fprintf(stderr, "no cuBLAS\n"); return 2; }
  const int NMAX = 2048;
  const size_t MAX = size_t(NMAX) * NMAX;
  float *A, *B, *C, *R;
  CK(cudaMalloc(&A, MAX * 4)); CK(cudaMalloc(&B, MAX * 4));
  CK(cudaMalloc(&C, MAX * 4)); CK(cudaMalloc(&R, MAX * 4));
  std::vector<float> hA(MAX), hB(MAX), got(MAX), ref(MAX);
  uint64_t seed = 3;
  for (auto& x : hA) x = unit(seed) - 0.5f;
  for (auto& x : hB) x = unit(seed) - 0.5f;
  CK(cudaMemcpy(A, hA.data(), MAX * 4, cudaMemcpyHostToDevice));
  CK(cudaMemcpy(B, hB.data(), MAX * 4, cudaMemcpyHostToDevice));
  const float one = 1, zero = 0;
  // Row-major C = A B is column-major C^T = B^T A^T.
  auto cublas = [&](int n) { cublasSgemm(h, CUBLAS_OP_N, CUBLAS_OP_N, n, n, n, &one, B, n, A, n, &zero, R, n); };
  std::printf("table\tcorrectness\nn\tmax_rel_err\n");
  for (int n : {64, 256, 1024, 2048}) {
    size_t nn = size_t(n) * n;
    cublas(n);
    CK(cudaMemset(C, 0xff, nn * 4));  // NaN: an element never written cannot pass
    sgemm(A, B, C, n);
    SOFT(v, cudaGetLastError());
    SOFT(v, cudaDeviceSynchronize());
    CK(cudaMemcpy(got.data(), C, nn * 4, cudaMemcpyDeviceToHost));
    CK(cudaMemcpy(ref.data(), R, nn * 4, cudaMemcpyDeviceToHost));
    double e = 0, scale = 0;
    for (size_t i = 0; i < nn; i++) {
      double d = std::fabs((double)got[i] - ref[i]);
      if (std::isnan(d)) { e = d; break; }  // a NaN anywhere fails the check
      if (d > e) e = d;
      scale = std::max(scale, (double)std::fabs(ref[i]));
    }
    std::printf("%d\t%.2e\n", n, e / scale);
    v.require(e / scale <= 1e-4, "C is wrong for n = " + std::to_string(n));
  }
  const int n = NMAX;
  const double flop = 2.0 * n * n * n;
  float ms_ref = time_ms([&] { cublas(n); }, 9, 1);
  float ms = time_ms([&] { sgemm(A, B, C, n); }, 9, 1);
  std::printf("table\tspeed\nvariant\tms\tgflops\tof_cublas\n");
  std::printf("cublas\t%.3f\t%.0f\t1.00\n", ms_ref, flop / ms_ref / 1e6);
  std::printf("yours\t%.3f\t%.0f\t%.2f\ntarget\t\t\t%.2f\n", ms, flop / ms / 1e6, ms_ref / ms, TARGET);
  v.require(ms_ref / ms >= TARGET, "below the speed target");
  return v.finish();
}
