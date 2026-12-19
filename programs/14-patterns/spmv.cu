// Chapter 14: sparse matrix times vector, y = A x, with A in CSR format (float).
// (1) scalar: one thread per row; (2) vector: one warp per row, lanes split the row and
// a shuffle reduction adds their parts; (3) cuSPARSE cusparseSpMV (CSR, default algorithm).
// Two matrices of 2^20 rows, generated from a fixed seed: "uniform" rows of 4..12 nonzeros,
// and "powerlaw" rows whose lengths follow a Pareto law (most rows short, a few very long).
// GB/s counts the bytes an SpMV cannot avoid: values and column indices (8 bytes per
// nonzero), the row pointers, x read once and y written once.
#include "../common/bench.cuh"
#include <cusparse.h>
#include <cmath>
#include <cstdint>

#define CS(x) do { cusparseStatus_t s_ = (x); if (s_ != CUSPARSE_STATUS_SUCCESS) { \
  std::fprintf(stderr, "cuSPARSE error %d at %s:%d\n", (int)s_, __FILE__, __LINE__); std::exit(2); } } while (0)

constexpr int ROWS = 1 << 20, T = 256;

inline uint64_t mix(uint64_t& s) {
  uint64_t z = (s += 0x9e3779b97f4a7c15ull);
  z = (z ^ (z >> 30)) * 0xbf58476d1ce4e5b9ull;
  z = (z ^ (z >> 27)) * 0x94d049bb133111ebull;
  return z ^ (z >> 31);
}
inline double unit(uint64_t& s) { return ((mix(s) >> 11) + 0.5) * (1.0 / (1ull << 53)); }  // (0, 1)

__global__ void spmv_scalar(const int* rp, const int* ci, const float* v, const float* x, float* y) {
  int r = blockIdx.x * blockDim.x + threadIdx.x;
  if (r >= ROWS) return;
  float acc = 0;
  for (int k = rp[r]; k < rp[r + 1]; k++) acc += v[k] * x[ci[k]];
  y[r] = acc;
}
__global__ void spmv_vector(const int* rp, const int* ci, const float* v, const float* x, float* y) {
  int r = (blockIdx.x * blockDim.x + threadIdx.x) / 32, lane = threadIdx.x & 31;
  if (r >= ROWS) return;
  float acc = 0;
  for (int k = rp[r] + lane; k < rp[r + 1]; k += 32) acc += v[k] * x[ci[k]];
  for (int o = 16; o > 0; o >>= 1) acc += __shfl_down_sync(0xffffffffu, acc, o);
  if (lane == 0) y[r] = acc;
}

int main() {
  device_header();
  std::printf("# rows\t%d (square matrices)\n# bytes\t8 per nonzero + 4 * (rows + 1) row pointers"
              " + 4 * rows for x + 4 * rows for y\n# flops\t2 per nonzero\n", ROWS);
  std::printf("table\tmatrices\nmatrix\tnnz\tmean_row\tmax_row\trows_over_32\n");
  struct Csr { std::vector<int> rp, ci; std::vector<float> v; };
  Csr m[2];
  const char* names[2] = {"uniform", "powerlaw"};
  for (int k = 0; k < 2; k++) {
    uint64_t seed = 2026 + k;
    Csr& c = m[k];
    c.rp.assign(ROWS + 1, 0);
    int over = 0, mx = 0;
    for (int r = 0; r < ROWS; r++) {
      int len;
      if (k == 0) len = 4 + int(mix(seed) % 9);
      else {  // Pareto with shape 1.2 and minimum 1.5: mean about 9, capped at 65536
        double l = 1.5 / std::pow(unit(seed), 1.0 / 1.2);
        len = l > 65536 ? 65536 : int(l);
      }
      c.rp[r + 1] = c.rp[r] + len;
      over += len > 32;
      if (len > mx) mx = len;
    }
    int nnz = c.rp[ROWS];
    c.ci.resize(nnz);
    c.v.resize(nnz);
    for (int r = 0; r < ROWS; r++)
      for (int j = c.rp[r]; j < c.rp[r + 1]; j++) {
        c.ci[j] = int(mix(seed) % ROWS);           // columns spread over the whole row
        c.v[j] = float(unit(seed));                // values in (0, 1)
      }
    std::printf("%s\t%d\t%.2f\t%d\t%d\n", names[k], nnz, double(nnz) / ROWS, mx, over);
  }
  std::vector<float> hx(ROWS);
  uint64_t seed = 99;
  for (auto& e : hx) e = float(unit(seed));
  float *x, *y;
  CK(cudaMalloc(&x, ROWS * 4));
  CK(cudaMalloc(&y, ROWS * 4));
  CK(cudaMemcpy(x, hx.data(), ROWS * 4, cudaMemcpyHostToDevice));
  cusparseHandle_t hs;
  CS(cusparseCreate(&hs));
  std::printf("table\tspmv\nmatrix\tvariant\tms\tgbps\tgflops\tmax_rel_err\tcheck\n");
  int failures = 0;
  for (int k = 0; k < 2; k++) {
    Csr& c = m[k];
    int nnz = c.rp[ROWS];
    std::vector<double> ref(ROWS);
    for (int r = 0; r < ROWS; r++) {
      double acc = 0;
      for (int j = c.rp[r]; j < c.rp[r + 1]; j++) acc += (double)c.v[j] * hx[c.ci[j]];
      ref[r] = acc;
    }
    int *rp, *ci;
    float* v;
    CK(cudaMalloc(&rp, (ROWS + 1) * 4));
    CK(cudaMalloc(&ci, (size_t)nnz * 4));
    CK(cudaMalloc(&v, (size_t)nnz * 4));
    CK(cudaMemcpy(rp, c.rp.data(), (ROWS + 1) * 4, cudaMemcpyHostToDevice));
    CK(cudaMemcpy(ci, c.ci.data(), (size_t)nnz * 4, cudaMemcpyHostToDevice));
    CK(cudaMemcpy(v, c.v.data(), (size_t)nnz * 4, cudaMemcpyHostToDevice));
    cusparseSpMatDescr_t A;
    cusparseDnVecDescr_t X, Y;
    CS(cusparseCreateCsr(&A, ROWS, ROWS, nnz, rp, ci, v, CUSPARSE_INDEX_32I, CUSPARSE_INDEX_32I,
                         CUSPARSE_INDEX_BASE_ZERO, CUDA_R_32F));
    CS(cusparseCreateDnVec(&X, ROWS, x, CUDA_R_32F));
    CS(cusparseCreateDnVec(&Y, ROWS, y, CUDA_R_32F));
    const float one = 1, zero = 0;
    size_t wb = 0;
    CS(cusparseSpMV_bufferSize(hs, CUSPARSE_OPERATION_NON_TRANSPOSE, &one, A, X, &zero, Y, CUDA_R_32F,
                               CUSPARSE_SPMV_ALG_DEFAULT, &wb));
    void* work;
    CK(cudaMalloc(&work, wb ? wb : 1));
    double bytes = 8.0 * nnz + 4.0 * (ROWS + 1) + 8.0 * ROWS;
    auto run = [&](const char* name, auto launch) {
      CK(cudaMemset(y, 0, ROWS * 4));
      float ms = time_ms(launch);
      std::vector<float> got(ROWS);
      CK(cudaMemcpy(got.data(), y, ROWS * 4, cudaMemcpyDeviceToHost));
      double e = 0;
      for (int r = 0; r < ROWS; r++) {
        double d = std::fabs(got[r] - ref[r]) / (ref[r] > 1 ? ref[r] : 1);
        if (std::isnan(d)) { e = d; break; }  // a NaN anywhere fails the check
        if (d > e) e = d;
      }
      bool ok = e <= 1e-3;  // float sums of up to 65536 terms against a double reference
      if (!ok) failures++;
      std::printf("%s\t%s\t%.4f\t%.1f\t%.1f\t%.2e\t%s\n", names[k], name, ms, bytes / ms / 1e6, 2.0 * nnz / ms / 1e6,
                  e, ok ? "ok" : "WRONG");
    };
    run("scalar_thread_per_row", [&] { spmv_scalar<<<ROWS / T, T>>>(rp, ci, v, x, y); });
    run("vector_warp_per_row", [&] { spmv_vector<<<ROWS / (T / 32), T>>>(rp, ci, v, x, y); });
    run("cusparse", [&] {
      CS(cusparseSpMV(hs, CUSPARSE_OPERATION_NON_TRANSPOSE, &one, A, X, &zero, Y, CUDA_R_32F,
                      CUSPARSE_SPMV_ALG_DEFAULT, work));
    });
    CS(cusparseDestroySpMat(A)); CS(cusparseDestroyDnVec(X)); CS(cusparseDestroyDnVec(Y));
    CK(cudaFree(work)); CK(cudaFree(rp)); CK(cudaFree(ci)); CK(cudaFree(v));
  }
  if (failures) std::fprintf(stderr, "%d products were wrong\n", failures);
  return failures ? 3 : 0;
}
