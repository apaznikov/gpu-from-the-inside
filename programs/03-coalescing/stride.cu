// Chapter 3: how a warp reads memory. Copy with a stride between neighbouring
// threads, and copy with a misaligned start.
#include "../common/bench.cuh"

__global__ void strided(const float* in, float* out, int n, int s) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    long j = (long)i * s % n;
    if (i < n) out[i] = in[j];
}

__global__ void offset(const float* in, float* out, int n, int o) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i + o < n) out[i] = in[i + o];
}

int main() {
    device_header();
    const int N = 1 << 24;
    float *in, *out;
    CK(cudaMalloc(&in, (N + 64) * sizeof(float)));
    CK(cudaMalloc(&out, N * sizeof(float)));
    CK(cudaMemset(in, 0, (N + 64) * sizeof(float)));
    std::printf("table\tstride\nstride\tms\tgbps\n");
    for (int s = 1; s <= 32; s++) {
        float ms = time_ms([&] { strided<<<N / 256, 256>>>(in, out, N, s); });
        std::printf("%d\t%.4f\t%.1f\n", s, ms, 2.0 * N * 4 / ms / 1e6);
    }
    std::printf("table\toffset\noffset\tms\tgbps\n");
    for (int o = 0; o <= 32; o++) {
        float ms = time_ms([&] { offset<<<N / 256, 256>>>(in, out, N, o); });
        std::printf("%d\t%.4f\t%.1f\n", o, ms, 2.0 * N * 4 / ms / 1e6);
    }
    return 0;
}
