// Chapter 6: C = A * B for square float matrices, four kernels and cuBLAS.
#include "../common/bench.cuh"
#include <cublas_v2.h>
#include <cmath>

__global__ void naive(const float* A, const float* B, float* C, int n) {  // threadIdx.x walks rows: uncoalesced
    int r = blockIdx.x * blockDim.x + threadIdx.x, c = blockIdx.y * blockDim.y + threadIdx.y;
    float acc = 0;
    for (int k = 0; k < n; k++) acc += A[r * n + k] * B[k * n + c];
    C[r * n + c] = acc;
}
__global__ void coalesced(const float* A, const float* B, float* C, int n) {  // threadIdx.x walks columns
    int c = blockIdx.x * blockDim.x + threadIdx.x, r = blockIdx.y * blockDim.y + threadIdx.y;
    float acc = 0;
    for (int k = 0; k < n; k++) acc += A[r * n + k] * B[k * n + c];
    C[r * n + c] = acc;
}
constexpr int TS = 32;
__global__ void tiled(const float* A, const float* B, float* C, int n) {  // shared-memory tiles
    __shared__ float a[TS][TS], b[TS][TS];
    int c = blockIdx.x * TS + threadIdx.x, r = blockIdx.y * TS + threadIdx.y;
    float acc = 0;
    for (int t = 0; t < n; t += TS) {
        a[threadIdx.y][threadIdx.x] = A[r * n + t + threadIdx.x];
        b[threadIdx.y][threadIdx.x] = B[(t + threadIdx.y) * n + c];
        __syncthreads();
#pragma unroll
        for (int k = 0; k < TS; k++) acc += a[threadIdx.y][k] * b[k][threadIdx.x];
        __syncthreads();
    }
    C[r * n + c] = acc;
}
// Register tiles: a 64x64 block tile, each thread computes a 4x4 patch of C.
constexpr int BM = 64, BK = 16, TM = 4;
__global__ void regtile(const float* A, const float* B, float* C, int n) {
    __shared__ float a[BK][BM], b[BK][BM];
    int tx = threadIdx.x % 16, ty = threadIdx.x / 16;
    int r0 = blockIdx.y * BM, c0 = blockIdx.x * BM;
    float acc[TM][TM] = {};
    for (int t = 0; t < n; t += BK) {
        for (int i = threadIdx.x; i < BM * BK; i += 256) {
            int rr = i / BK, kk = i % BK;
            a[kk][rr] = A[(r0 + rr) * n + t + kk];
            int k2 = i / BM, cc = i % BM;
            b[k2][cc] = B[(t + k2) * n + c0 + cc];
        }
        __syncthreads();
#pragma unroll
        for (int k = 0; k < BK; k++) {
            float ra[TM], rb[TM];
#pragma unroll
            for (int i = 0; i < TM; i++) { ra[i] = a[k][ty * TM + i]; rb[i] = b[k][tx * TM + i]; }
#pragma unroll
            for (int i = 0; i < TM; i++)
#pragma unroll
                for (int j = 0; j < TM; j++) acc[i][j] += ra[i] * rb[j];
        }
        __syncthreads();
    }
    for (int i = 0; i < TM; i++)
        for (int j = 0; j < TM; j++) C[(r0 + ty * TM + i) * n + c0 + tx * TM + j] = acc[i][j];
}

int main() {
    device_header();
    const int n = 2048;
    size_t bytes = (size_t)n * n * 4;
    std::vector<float> hA(n * (size_t)n), hB(n * (size_t)n), ref(n * (size_t)n), got(n * (size_t)n);
    for (size_t i = 0; i < hA.size(); i++) { hA[i] = (i * 37 % 101) / 101.f - .5f; hB[i] = (i * 53 % 97) / 97.f - .5f; }
    float *A, *B, *C;
    CK(cudaMalloc(&A, bytes)); CK(cudaMalloc(&B, bytes)); CK(cudaMalloc(&C, bytes));
    CK(cudaMemcpy(A, hA.data(), bytes, cudaMemcpyHostToDevice));
    CK(cudaMemcpy(B, hB.data(), bytes, cudaMemcpyHostToDevice));
    cublasHandle_t h; cublasCreate(&h);
    const float one = 1, zero = 0;
    // row-major C = A*B is column-major C^T = B^T * A^T
    auto cub = [&] { cublasSgemm(h, CUBLAS_OP_N, CUBLAS_OP_N, n, n, n, &one, B, n, A, n, &zero, C, n); };
    cub(); CK(cudaDeviceSynchronize());
    CK(cudaMemcpy(ref.data(), C, bytes, cudaMemcpyDeviceToHost));
    std::printf("# check\tC[0]=%.6f C[last]=%.6f\n", ref[0], ref[ref.size() - 1]);
    double flop = 2.0 * n * n * n;
    std::printf("table\tkernels\nkernel\tms\tgflops\tmax_err\n");
    auto run = [&](const char* name, auto launch) {
        CK(cudaMemset(C, 0, bytes));
        float ms = time_ms(launch, 9, 1);
        CK(cudaMemcpy(got.data(), C, bytes, cudaMemcpyDeviceToHost));
        double e = 0;
        for (size_t i = 0; i < got.size(); i++) {
            double d = std::fabs((double)got[i] - ref[i]);
            if (!(d <= e)) e = d;  // also catches NaN
        }
        std::printf("%s\t%.3f\t%.0f\t%.2e\n", name, ms, flop / ms / 1e6, e);
    };
    run("naive", [&] { naive<<<dim3(n / 16, n / 16), dim3(16, 16)>>>(A, B, C, n); });
    run("coalesced", [&] { coalesced<<<dim3(n / 16, n / 16), dim3(16, 16)>>>(A, B, C, n); });
    run("smem_tiles", [&] { tiled<<<dim3(n / TS, n / TS), dim3(TS, TS)>>>(A, B, C, n); });
    run("register_tiles", [&] { regtile<<<dim3(n / BM, n / BM), 256>>>(A, B, C, n); });
    run("cublas", cub);
    return 0;
}
