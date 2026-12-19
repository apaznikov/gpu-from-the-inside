// Chapter 6, libraries: C = A * B for square float matrices at n = 2048 and 4096 with the
// chapter's four kernels (included from matmul.cu unchanged; its main is renamed here),
// cuBLAS SGEMM, cuBLASLt matmul in FP32, and one CUTLASS SGEMM: the default
// cutlass::gemm::device::Gemm for float on CUDA cores (SIMT), header-only, from the release
// tag the Makefile names. All matrices are row-major; cuBLAS and cuBLASLt, which assume
// column-major storage, compute C^T = B^T A^T, the same bytes. The reference is cuBLAS.
#include "../common/bench.cuh"
#include <cublas_v2.h>
#include <cublasLt.h>
#include <cutlass/cutlass.h>
#include <cutlass/version.h>
#include <cutlass/gemm/device/gemm.h>
#include <cmath>
#define main chapter6_main
#include "matmul.cu"
#undef main

#define LT(x) do { cublasStatus_t s_ = (x); if (s_ != CUBLAS_STATUS_SUCCESS) { \
  std::fprintf(stderr, "cuBLAS error %d at %s:%d\n", (int)s_, __FILE__, __LINE__); std::exit(2); } } while (0)

using Row = cutlass::layout::RowMajor;
using CutlassSgemm = cutlass::gemm::device::Gemm<float, Row, float, Row, float, Row>;

int main() {
  device_header();
  std::printf("# cutlass\t%d.%d.%d\n# cublaslt\t%zu\n", CUTLASS_MAJOR, CUTLASS_MINOR, CUTLASS_PATCH,
              cublasLtGetVersion());
  std::printf("# cutlass_tile\t%dx%dx%d threadblock, %dx%dx%d warp, %d stages\n",
              CutlassSgemm::ThreadblockShape::kM, CutlassSgemm::ThreadblockShape::kN,
              CutlassSgemm::ThreadblockShape::kK, CutlassSgemm::WarpShape::kM, CutlassSgemm::WarpShape::kN,
              CutlassSgemm::WarpShape::kK, CutlassSgemm::kStages);
  std::printf("# error\tlargest |C - C_cublas| divided by the largest |C_cublas|\n");
  std::printf("table\tkernels\nn\tkernel\tms\tgflops\tmax_rel_err\tcheck\n");
  cublasHandle_t h;
  LT(cublasCreate(&h));
  cublasLtHandle_t lt;
  LT(cublasLtCreate(&lt));
  const size_t WS = size_t(32) << 20;
  void* ws;
  CK(cudaMalloc(&ws, WS));
  int failures = 0;
  for (int n : {2048, 4096}) {
    size_t bytes = (size_t)n * n * 4;
    std::vector<float> hA(n * (size_t)n), hB(n * (size_t)n), ref(n * (size_t)n), got(n * (size_t)n);
    for (size_t i = 0; i < hA.size(); i++) { hA[i] = (i * 37 % 101) / 101.f - .5f; hB[i] = (i * 53 % 97) / 97.f - .5f; }
    float *A, *B, *C;
    CK(cudaMalloc(&A, bytes)); CK(cudaMalloc(&B, bytes)); CK(cudaMalloc(&C, bytes));
    CK(cudaMemcpy(A, hA.data(), bytes, cudaMemcpyHostToDevice));
    CK(cudaMemcpy(B, hB.data(), bytes, cudaMemcpyHostToDevice));
    const float one = 1, zero = 0;
    auto cub = [&] { LT(cublasSgemm(h, CUBLAS_OP_N, CUBLAS_OP_N, n, n, n, &one, B, n, A, n, &zero, C, n)); };
    cub();
    CK(cudaDeviceSynchronize());
    CK(cudaMemcpy(ref.data(), C, bytes, cudaMemcpyDeviceToHost));
    double scale = 0;
    for (float v : ref) scale = std::max(scale, (double)std::fabs(v));
    // cuBLASLt: FP32 compute, the first algorithm its heuristic proposes.
    cublasLtMatmulDesc_t op;
    cublasLtMatrixLayout_t lay;
    cublasLtMatmulPreference_t pref;
    LT(cublasLtMatmulDescCreate(&op, CUBLAS_COMPUTE_32F, CUDA_R_32F));
    LT(cublasLtMatrixLayoutCreate(&lay, CUDA_R_32F, n, n, n));
    LT(cublasLtMatmulPreferenceCreate(&pref));
    LT(cublasLtMatmulPreferenceSetAttribute(pref, CUBLASLT_MATMUL_PREF_MAX_WORKSPACE_BYTES, &WS, sizeof WS));
    cublasLtMatmulHeuristicResult_t heur;
    int found = 0;
    LT(cublasLtMatmulAlgoGetHeuristic(lt, op, lay, lay, lay, lay, pref, 1, &heur, &found));
    if (!found) { std::fprintf(stderr, "cuBLASLt found no algorithm\n"); return 2; }
    auto ltmm = [&] {
      LT(cublasLtMatmul(lt, op, &one, B, lay, A, lay, &zero, C, lay, C, lay, &heur.algo, ws, WS, 0));
    };
    CutlassSgemm cutlass_gemm;
    CutlassSgemm::Arguments args({n, n, n}, {A, n}, {B, n}, {C, n}, {C, n}, {1.f, 0.f});
    auto cutl = [&] {
      if (cutlass_gemm(args) != cutlass::Status::kSuccess) { std::fprintf(stderr, "CUTLASS failed\n"); std::exit(2); }
    };
    double flop = 2.0 * n * n * n;
    auto run = [&](const char* name, auto launch) {
      CK(cudaMemset(C, 0, bytes));
      float ms = time_ms(launch, 9, 1);
      CK(cudaMemcpy(got.data(), C, bytes, cudaMemcpyDeviceToHost));
      double e = 0;
      for (size_t i = 0; i < got.size(); i++) {
        double d = std::fabs((double)got[i] - ref[i]);
        if (std::isnan(d)) { e = d; break; }  // a NaN anywhere fails the check
        if (d > e) e = d;
      }
      e /= scale;
      bool ok = e <= 1e-4;
      failures += !ok;
      std::printf("%d\t%s\t%.3f\t%.0f\t%.2e\t%s\n", n, name, ms, flop / ms / 1e6, e, ok ? "ok" : "WRONG");
    };
    run("naive", [&] { naive<<<dim3(n / 16, n / 16), dim3(16, 16)>>>(A, B, C, n); });
    run("coalesced", [&] { coalesced<<<dim3(n / 16, n / 16), dim3(16, 16)>>>(A, B, C, n); });
    run("smem_tiles", [&] { tiled<<<dim3(n / TS, n / TS), dim3(TS, TS)>>>(A, B, C, n); });
    run("register_tiles", [&] { regtile<<<dim3(n / BM, n / BM), 256>>>(A, B, C, n); });
    run("cublas", cub);
    run("cublaslt", ltmm);
    run("cutlass_simt", cutl);
    LT(cublasLtMatmulPreferenceDestroy(pref));
    LT(cublasLtMatrixLayoutDestroy(lay));
    LT(cublasLtMatmulDescDestroy(op));
    CK(cudaFree(A)); CK(cudaFree(B)); CK(cudaFree(C));
  }
  if (failures) std::fprintf(stderr, "%d products were wrong\n", failures);
  return failures ? 3 : 0;
}
