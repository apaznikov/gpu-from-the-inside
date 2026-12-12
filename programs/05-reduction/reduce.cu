// Chapter 5: sum of 2^25 floats in seven steps, each kernel one idea better than
// the last, plus a warp-shuffle version. Bandwidth is the measure: the sum is memory-bound.
#include "../common/bench.cuh"
#define B 256

__global__ void r1(const float* in, float* out) {  // interleaved, divergent branch
    __shared__ float s[B];
    unsigned t = threadIdx.x, i = blockIdx.x * B + t;
    s[t] = in[i]; __syncthreads();
    for (unsigned k = 1; k < B; k *= 2) { if (t % (2 * k) == 0) s[t] += s[t + k]; __syncthreads(); }
    if (t == 0) out[blockIdx.x] = s[0];
}
__global__ void r2(const float* in, float* out) {  // interleaved, strided index: bank conflicts
    __shared__ float s[B];
    unsigned t = threadIdx.x, i = blockIdx.x * B + t;
    s[t] = in[i]; __syncthreads();
    for (unsigned k = 1; k < B; k *= 2) { unsigned j = 2 * k * t; if (j < B) s[j] += s[j + k]; __syncthreads(); }
    if (t == 0) out[blockIdx.x] = s[0];
}
__global__ void r3(const float* in, float* out) {  // sequential addressing
    __shared__ float s[B];
    unsigned t = threadIdx.x, i = blockIdx.x * B + t;
    s[t] = in[i]; __syncthreads();
    for (unsigned k = B / 2; k > 0; k >>= 1) { if (t < k) s[t] += s[t + k]; __syncthreads(); }
    if (t == 0) out[blockIdx.x] = s[0];
}
__global__ void r4(const float* in, float* out) {  // first add during the load
    __shared__ float s[B];
    unsigned t = threadIdx.x, i = blockIdx.x * 2 * B + t;
    s[t] = in[i] + in[i + B]; __syncthreads();
    for (unsigned k = B / 2; k > 0; k >>= 1) { if (t < k) s[t] += s[t + k]; __syncthreads(); }
    if (t == 0) out[blockIdx.x] = s[0];
}
__device__ void warp_tail(volatile float* s, unsigned t) {
    s[t] += s[t + 32]; __syncwarp(); s[t] += s[t + 16]; __syncwarp(); s[t] += s[t + 8]; __syncwarp();
    s[t] += s[t + 4]; __syncwarp(); s[t] += s[t + 2]; __syncwarp(); s[t] += s[t + 1];
}
__global__ void r5(const float* in, float* out) {  // last warp without barriers
    __shared__ float s[B];
    unsigned t = threadIdx.x, i = blockIdx.x * 2 * B + t;
    s[t] = in[i] + in[i + B]; __syncthreads();
    for (unsigned k = B / 2; k > 32; k >>= 1) { if (t < k) s[t] += s[t + k]; __syncthreads(); }
    if (t < 32) warp_tail(s, t);
    if (t == 0) out[blockIdx.x] = s[0];
}
__global__ void r6(const float* in, float* out) {  // loop fully unrolled (B known at compile time)
    __shared__ float s[B];
    unsigned t = threadIdx.x, i = blockIdx.x * 2 * B + t;
    s[t] = in[i] + in[i + B]; __syncthreads();
#pragma unroll
    for (unsigned k = B / 2; k > 32; k >>= 1) { if (t < k) s[t] += s[t + k]; __syncthreads(); }
    if (t < 32) warp_tail(s, t);
    if (t == 0) out[blockIdx.x] = s[0];
}
__global__ void r7(const float* in, float* out, unsigned n) {  // many elements per thread
    __shared__ float s[B];
    unsigned t = threadIdx.x;
    float acc = 0;
    for (unsigned i = blockIdx.x * B + t; i < n; i += gridDim.x * B) acc += in[i];
    s[t] = acc; __syncthreads();
#pragma unroll
    for (unsigned k = B / 2; k > 32; k >>= 1) { if (t < k) s[t] += s[t + k]; __syncthreads(); }
    if (t < 32) warp_tail(s, t);
    if (t == 0) out[blockIdx.x] = s[0];
}
__global__ void r8(const float* in, float* out, unsigned n) {  // shuffles instead of shared memory
    __shared__ float w[B / 32];
    unsigned t = threadIdx.x;
    float acc = 0;
    for (unsigned i = blockIdx.x * B + t; i < n; i += gridDim.x * B) acc += in[i];
    for (int o = 16; o > 0; o >>= 1) acc += __shfl_down_sync(0xffffffffu, acc, o);
    if ((t & 31) == 0) w[t / 32] = acc;
    __syncthreads();
    if (t < 32) {
        acc = t < B / 32 ? w[t] : 0;
        for (int o = 16; o > 0; o >>= 1) acc += __shfl_down_sync(0xffffffffu, acc, o);
        if (t == 0) out[blockIdx.x] = acc;
    }
}

int main() {
    device_header();
    const unsigned N = 1u << 25;
    float *in, *out;
    CK(cudaMalloc(&in, N * 4));
    CK(cudaMalloc(&out, N / B * 4));
    std::vector<float> h(N, 1.0f);
    CK(cudaMemcpy(in, h.data(), N * 4, cudaMemcpyHostToDevice));
    int sms = 0;
    CK(cudaDeviceGetAttribute(&sms, cudaDevAttrMultiProcessorCount, 0));
    const unsigned G7 = sms * 8;
    auto check = [&](unsigned blocks) {
        std::vector<float> o(blocks);
        CK(cudaMemcpy(o.data(), out, blocks * 4, cudaMemcpyDeviceToHost));
        double s = 0; for (float v : o) s += v; return s;
    };
    std::printf("table\tsteps\nstep\tkernel\tms\tgbps\tsum\n");
    struct K { const char* n; unsigned blocks; };
    auto run = [&](int step, const char* name, unsigned blocks, auto launch) {
        float ms = time_ms(launch);
        std::printf("%d\t%s\t%.4f\t%.1f\t%.0f\n", step, name, ms, N * 4.0 / ms / 1e6, check(blocks));
    };
    run(1, "interleaved_divergent", N / B, [&] { r1<<<N / B, B>>>(in, out); });
    run(2, "interleaved_bank_conflicts", N / B, [&] { r2<<<N / B, B>>>(in, out); });
    run(3, "sequential_addressing", N / B, [&] { r3<<<N / B, B>>>(in, out); });
    run(4, "add_during_load", N / B / 2, [&] { r4<<<N / B / 2, B>>>(in, out); });
    run(5, "unrolled_last_warp", N / B / 2, [&] { r5<<<N / B / 2, B>>>(in, out); });
    run(6, "fully_unrolled", N / B / 2, [&] { r6<<<N / B / 2, B>>>(in, out); });
    run(7, "many_per_thread", G7, [&] { r7<<<G7, B>>>(in, out, N); });
    run(8, "warp_shuffle", G7, [&] { r8<<<G7, B>>>(in, out, N); });
    std::printf("table\tcopy\nkernel\tms\tgbps\n");
    float* dst;
    CK(cudaMalloc(&dst, N * 4));
    float ms = time_ms([&] { CK(cudaMemcpyAsync(dst, in, N * 4, cudaMemcpyDeviceToDevice)); });
    std::printf("device_to_device_copy\t%.4f\t%.1f\n", ms, 2.0 * N * 4 / ms / 1e6);
    return 0;
}
