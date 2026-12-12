// Chapter 7: tensor cores and precision. The same product in FP32 on CUDA cores,
// FP16 on tensor cores with FP32 and with FP16 accumulation, and a hand-written WMMA kernel.
// Errors are measured against a double-precision reference on sampled elements.
#include "../common/bench.cuh"
#include <cublas_v2.h>
#include <cuda_fp16.h>
#include <mma.h>
#include <cmath>
using namespace nvcuda;

__global__ void wmma_gemm(const half* A, const half* B, float* C, int n) {  // one warp per 16x16 tile of C
    int warp = (blockIdx.x * blockDim.x + threadIdx.x) / 32;
    int tr = warp / (n / 16), tc = warp % (n / 16);
    wmma::fragment<wmma::matrix_a, 16, 16, 16, half, wmma::row_major> a;
    wmma::fragment<wmma::matrix_b, 16, 16, 16, half, wmma::row_major> b;
    wmma::fragment<wmma::accumulator, 16, 16, 16, float> c;
    wmma::fill_fragment(c, 0.f);
    for (int k = 0; k < n; k += 16) {
        wmma::load_matrix_sync(a, A + tr * 16 * n + k, n);
        wmma::load_matrix_sync(b, B + k * n + tc * 16, n);
        wmma::mma_sync(c, a, b, c);
    }
    wmma::store_matrix_sync(C + tr * 16 * n + tc * 16, c, n, wmma::mem_row_major);
}
__global__ void to_half(const float* x, half* y, int n) { int i = blockIdx.x * blockDim.x + threadIdx.x; if (i < n) y[i] = __float2half(x[i]); }
__global__ void to_float(const half* x, float* y, int n) { int i = blockIdx.x * blockDim.x + threadIdx.x; if (i < n) y[i] = __half2float(x[i]); }

int main() {
    device_header();
    const int n = 4096;
    size_t nn = (size_t)n * n;
    std::vector<float> hA(nn), hB(nn), got(nn);
    unsigned s = 1;
    auto rnd = [&] { s = s * 1664525u + 1013904223u; return (s >> 8) / 16777216.f; };
    for (auto& v : hA) v = rnd();          // values in [0,1): sums grow, so FP16 accumulation hurts
    for (auto& v : hB) v = rnd();
    float *A, *B, *C; half *Ah, *Bh, *Ch;
    CK(cudaMalloc(&A, nn * 4)); CK(cudaMalloc(&B, nn * 4)); CK(cudaMalloc(&C, nn * 4));
    CK(cudaMalloc(&Ah, nn * 2)); CK(cudaMalloc(&Bh, nn * 2)); CK(cudaMalloc(&Ch, nn * 2));
    CK(cudaMemcpy(A, hA.data(), nn * 4, cudaMemcpyHostToDevice));
    CK(cudaMemcpy(B, hB.data(), nn * 4, cudaMemcpyHostToDevice));
    to_half<<<(nn + 255) / 256, 256>>>(A, Ah, nn);
    to_half<<<(nn + 255) / 256, 256>>>(B, Bh, nn);
    cublasHandle_t h; cublasCreate(&h);
    const float one = 1, zero = 0; const half hone = __float2half(1.f), hzero = __float2half(0.f);
    double flop = 2.0 * n * n * n;
    // reference on 64 sampled elements, in double, from the FP16-rounded inputs and from the FP32 inputs
    auto err = [&](bool fp16in) {
        double e = 0;
        for (int t = 0; t < 64; t++) {
            int r = (t * 997) % n, c = (t * 389) % n;
            double ref = 0;
            for (int k = 0; k < n; k++) {
                double a = fp16in ? (double)__half2float(__float2half(hA[(size_t)r * n + k])) : hA[(size_t)r * n + k];
                double b = fp16in ? (double)__half2float(__float2half(hB[(size_t)k * n + c])) : hB[(size_t)k * n + c];
                ref += a * b;
            }
            e = std::fmax(e, std::fabs(got[(size_t)r * n + c] - ref) / ref);
        }
        return e;
    };
    std::printf("table\tgemm\nkernel\tunits\tms\ttflops\tmax_rel_err\n");
    auto run = [&](const char* name, const char* units, bool fp16in, bool halfout, auto launch) {
        float ms = time_ms(launch, 9, 2);
        if (halfout) { to_float<<<(nn + 255) / 256, 256>>>(Ch, C, nn); }
        CK(cudaMemcpy(got.data(), C, nn * 4, cudaMemcpyDeviceToHost));
        std::printf("%s\t%s\t%.3f\t%.2f\t%.2e\n", name, units, ms, flop / ms / 1e9, err(fp16in));
    };
    run("sgemm_fp32", "cuda_cores", false, false, [&] {
        cublasSgemm(h, CUBLAS_OP_N, CUBLAS_OP_N, n, n, n, &one, B, n, A, n, &zero, C, n); });
    run("fp16_in_fp32_acc", "tensor_cores", true, false, [&] {
        cublasGemmEx(h, CUBLAS_OP_N, CUBLAS_OP_N, n, n, n, &one, Bh, CUDA_R_16F, n, Ah, CUDA_R_16F, n,
                     &zero, C, CUDA_R_32F, n, CUBLAS_COMPUTE_32F, CUBLAS_GEMM_DEFAULT_TENSOR_OP); });
    run("fp16_in_fp16_acc", "tensor_cores", true, true, [&] {
        cublasGemmEx(h, CUBLAS_OP_N, CUBLAS_OP_N, n, n, n, &hone, Bh, CUDA_R_16F, n, Ah, CUDA_R_16F, n,
                     &hzero, Ch, CUDA_R_16F, n, CUBLAS_COMPUTE_16F, CUBLAS_GEMM_DEFAULT_TENSOR_OP); });
    run("wmma_simple", "tensor_cores", true, false, [&] {
        wmma_gemm<<<(n / 16) * (n / 16) / 8, 256>>>(Ah, Bh, C, n); });
    return 0;
}
