// Chapter 4: shared memory banks. Each thread reads shared memory at lane * stride;
// then three matrix transposes: naive, through a shared tile, and through a padded tile.
#include "../common/bench.cuh"

__global__ void bank_stride(float* out, int stride, int iters) {
    __shared__ float s[32 * 33];
    for (int i = threadIdx.x; i < 32 * 33; i += blockDim.x) s[i] = i;
    __syncthreads();
    int lane = threadIdx.x & 31;
    int idx = (lane * stride) % (32 * 33);
    float acc = 0;
    for (int k = 0; k < iters; k++) { acc += s[idx]; idx = (idx + 32 * stride) % (32 * 33); }
    out[blockIdx.x * blockDim.x + threadIdx.x] = acc;
}

constexpr int T = 32;
__global__ void tr_naive(const float* in, float* out, int n) {
    int x = blockIdx.x * T + threadIdx.x, y = blockIdx.y * T + threadIdx.y;
    for (int j = 0; j < T; j += 8) out[x * n + y + j] = in[(y + j) * n + x];
}
template <int PAD>
__global__ void tr_tile(const float* in, float* out, int n) {
    __shared__ float t[T][T + PAD];
    int x = blockIdx.x * T + threadIdx.x, y = blockIdx.y * T + threadIdx.y;
    for (int j = 0; j < T; j += 8) t[threadIdx.y + j][threadIdx.x] = in[(y + j) * n + x];
    __syncthreads();
    x = blockIdx.y * T + threadIdx.x; y = blockIdx.x * T + threadIdx.y;
    for (int j = 0; j < T; j += 8) out[(y + j) * n + x] = t[threadIdx.x][threadIdx.y + j];
}

int main() {
    device_header();
    float* o;
    CK(cudaMalloc(&o, 1 << 24));
    std::printf("table\tstride\nstride\tms\n");
    for (int s = 1; s <= 33; s++) {
        float ms = time_ms([&] { bank_stride<<<1024, 256>>>(o, s, 4096); });
        std::printf("%d\t%.4f\n", s, ms);
    }
    const int n = 4096;
    float *a, *b;
    CK(cudaMalloc(&a, (size_t)n * n * 4));
    CK(cudaMalloc(&b, (size_t)n * n * 4));
    CK(cudaMemset(a, 0, (size_t)n * n * 4));
    dim3 g(n / T, n / T), blk(T, 8);
    std::printf("table\ttranspose\nkernel\tms\tgbps\n");
    float m0 = time_ms([&] { tr_naive<<<g, blk>>>(a, b, n); });
    float m1 = time_ms([&] { tr_tile<0><<<g, blk>>>(a, b, n); });
    float m2 = time_ms([&] { tr_tile<1><<<g, blk>>>(a, b, n); });
    double bytes = 2.0 * n * n * 4;
    std::printf("naive\t%.4f\t%.1f\ntile\t%.4f\t%.1f\ntile_padded\t%.4f\t%.1f\n",
                m0, bytes / m0 / 1e6, m1, bytes / m1 / 1e6, m2, bytes / m2 / 1e6);
    return 0;
}
