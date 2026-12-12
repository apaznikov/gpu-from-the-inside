// Chapter 8: fusion. y = gelu(x * w + b) over a large vector: three kernels with
// intermediates in global memory against one fused kernel.
#include "../common/bench.cuh"

__device__ __forceinline__ float gelu(float x) { return 0.5f * x * (1.f + tanhf(0.7978845608f * (x + 0.044715f * x * x * x))); }
__global__ void mul(const float* x, const float* w, float* t, int n) { int i = blockIdx.x * blockDim.x + threadIdx.x; if (i < n) t[i] = x[i] * w[i]; }
__global__ void add(const float* t, const float* b, float* u, int n) { int i = blockIdx.x * blockDim.x + threadIdx.x; if (i < n) u[i] = t[i] + b[i]; }
__global__ void act(const float* u, float* y, int n) { int i = blockIdx.x * blockDim.x + threadIdx.x; if (i < n) y[i] = gelu(u[i]); }
__global__ void fused(const float* x, const float* w, const float* b, float* y, int n) {
    int i = blockIdx.x * blockDim.x + threadIdx.x; if (i < n) y[i] = gelu(x[i] * w[i] + b[i]);
}

int main() {
    device_header();
    std::printf("table\tfusion\nn\tunfused_ms\tfused_ms\tunfused_bytes\tfused_bytes\n");
    float *x, *w, *b, *t, *u, *y;
    const int NMAX = 1 << 26;
    for (float** p : {&x, &w, &b, &t, &u, &y}) { CK(cudaMalloc(p, NMAX * 4)); CK(cudaMemset(*p, 0, NMAX * 4)); }
    for (int n = 1 << 12; n <= NMAX; n <<= 2) {
        int g = (n + 255) / 256;
        float m3 = time_ms([&] { mul<<<g, 256>>>(x, w, t, n); add<<<g, 256>>>(t, b, u, n); act<<<g, 256>>>(u, y, n); });
        float m1 = time_ms([&] { fused<<<g, 256>>>(x, w, b, y, n); });
        std::printf("%d\t%.4f\t%.4f\t%lld\t%lld\n", n, m3, m1, 8LL * n * 4, 4LL * n * 4);
    }
    return 0;
}
