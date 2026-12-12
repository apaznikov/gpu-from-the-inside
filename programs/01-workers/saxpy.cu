// Chapter 1: one simple kernel (y = a*x + y) across problem sizes and block sizes.
// Shows that a GPU needs tens of thousands of threads before it is busy.
#include "../common/bench.cuh"

__global__ void saxpy(int n, float a, const float* x, float* y) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i < n) y[i] = a * x[i] + y[i];
}

int main() {
    device_header();
    const int NMAX = 1 << 26;
    float *x, *y;
    CK(cudaMalloc(&x, NMAX * sizeof(float)));
    CK(cudaMalloc(&y, NMAX * sizeof(float)));
    CK(cudaMemset(x, 0, NMAX * sizeof(float)));
    CK(cudaMemset(y, 0, NMAX * sizeof(float)));
    std::printf("table\tsize\nn\tms\tgbps\n");
    for (int n = 1 << 10; n <= NMAX; n <<= 2) {
        float ms = time_ms([&] { saxpy<<<(n + 255) / 256, 256>>>(n, 2.f, x, y); });
        std::printf("%d\t%.5f\t%.1f\n", n, ms, 3.0 * n * 4 / ms / 1e6);
    }
    std::printf("table\tblock\nblock\tms\tgbps\n");
    for (int b = 32; b <= 1024; b <<= 1) {
        int n = NMAX;
        float ms = time_ms([&] { saxpy<<<(n + b - 1) / b, b>>>(n, 2.f, x, y); });
        std::printf("%d\t%.4f\t%.1f\n", b, ms, 3.0 * n * 4 / ms / 1e6);
    }
    return 0;
}
