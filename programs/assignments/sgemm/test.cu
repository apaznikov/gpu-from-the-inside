// Test and benchmark for the SGEMM assignment. Do not edit; edit sgemm.cu.
#include "../common/harness.cuh"
#include "sgemm.h"
#include <cublas_v2.h>
using namespace harness;

constexpr double TARGET = 0.25;  // of cuBLAS GFLOP/s at n = 2048
constexpr double CEILING = 1.2;  // above this fraction of cuBLAS the work was not done
constexpr double TOL = 1e-4;     // largest |C - C_cublas| / largest |C_cublas|

int main() {
  device_header();
  uint64_t s = seed();
  Verdict v;
  cublasHandle_t hb;
  if (cublasCreate(&hb) != CUBLAS_STATUS_SUCCESS) { std::fprintf(stderr, "no cuBLAS\n"); return 2; }
  const int NMAX = 2048;
  const size_t MAX = size_t(NMAX) * NMAX;
  float *A, *B, *C, *R;
  HK(cudaMalloc(&A, MAX * 4)); HK(cudaMalloc(&B, MAX * 4));
  HK(cudaMalloc(&C, MAX * 4)); HK(cudaMalloc(&R, MAX * 4));
  std::vector<float> hA(MAX), hB(MAX), got(MAX), ref(MAX);
  const float one = 1, zero = 0;
  // Row-major C = A B is column-major C^T = B^T A^T.
  auto cublas = [&](int n) { cublasSgemm(hb, CUBLAS_OP_N, CUBLAS_OP_N, n, n, n, &one, B, n, A, n, &zero, R, n); };
  std::printf("table\tcorrectness\nn\tmax_rel_err\n");
  double scale = 0;
  for (int n : {64, 256, 1024, NMAX}) {  // the timed size last
    size_t nn = size_t(n) * n;
    for (size_t i = 0; i < nn; i++) { hA[i] = unit(s) - 0.5f; hB[i] = unit(s) - 0.5f; }
    HK(cudaMemcpy(A, hA.data(), nn * 4, cudaMemcpyHostToDevice));
    HK(cudaMemcpy(B, hB.data(), nn * 4, cudaMemcpyHostToDevice));
    cublas(n);
    HK(cudaMemcpy(ref.data(), R, nn * 4, cudaMemcpyDeviceToHost));
    scale = 0;
    for (size_t i = 0; i < nn; i++) scale = std::max(scale, (double)std::fabs(ref[i]));
    // The reference itself, on 64 entries against the CPU in double precision.
    for (int k = 0; k < 64; k++) {
      int r = int(mix(s) % n), c = int(mix(s) % n);
      double acc = 0;
      for (int j = 0; j < n; j++) acc += (double)hA[size_t(r) * n + j] * hB[size_t(j) * n + c];
      if (std::fabs(acc - ref[size_t(r) * n + c]) > TOL * scale) { std::fprintf(stderr, "cuBLAS reference wrong\n"); std::exit(2); }
    }
    HK(cudaMemset(C, 0xff, nn * 4));  // NaN: an element never written cannot pass
    HK(cudaDeviceSynchronize());  // the harness's memset is finished before the student's code runs, on any stream
    stage() = 1;
    sgemm(A, B, C, n);
    SOFT(v, cudaGetLastError());
    SOFT(v, cudaDeviceSynchronize());
    HK(cudaMemcpy(got.data(), C, nn * 4, cudaMemcpyDeviceToHost));
    double e = 0;
    for (size_t i = 0; i < nn; i++) {
      double d = std::fabs((double)got[i] - ref[i]);
      if (std::isnan(d)) { e = d; break; }
      if (d > e) e = d;
    }
    std::printf("%d\t%.2e\n", n, e / scale);
    v.require(e / scale <= TOL, "C is wrong for n = " + std::to_string(n));
  }
  const int n = NMAX;
  Arm ref_arm{"cublas", [&] { cublas(n); }};
  Arm yours{"yours", [&] { sgemm(A, B, C, n); }};
  yours.student = true;
  yours.before = [&] { HK(cudaMemset(C, 0xff, MAX * 4)); };
  yours.check = [&] { return bad_f(C, R, MAX, float(TOL * scale), 0) == 0; };
  // Before every round one element of A changes, which changes a row of C.
  measure({&ref_arm, &yours}, [&] {
    size_t p = mix(s) % MAX;
    float x = unit(s) - 0.5f;
    HK(cudaMemcpy(A + p, &x, 4, cudaMemcpyHostToDevice));
  });
  print_arms({&ref_arm, &yours});
  const double flop = 2.0 * n * n * n;
  double ratio = ref_arm.median() / yours.median();
  std::printf("table\tspeed\nvariant\tgflops\tof_cublas\n");
  std::printf("cublas\t%.0f\t1.00\nyours\t%.0f\t%.2f\ntarget\t\t%.2f\n", flop / ref_arm.median() / 1e6,
              flop / yours.median() / 1e6, ratio, TARGET);
  v.require(yours.wrong == 0, std::to_string(yours.wrong) + " of " + std::to_string(yours.calls) +
                                  " timed calls gave a wrong result");
  v.require(ratio <= CEILING, "implausibly fast: was the work skipped?");
  v.require(ratio >= TARGET, "below the speed target");
  return v.finish();
}
