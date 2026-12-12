// Chapter 2: branch divergence. Threads take branch A or B by (lane / G) & 1.
// While G is below the warp width, every warp runs both branches.
#include "../common/bench.cuh"

__global__ void branchy(float* buf, int g, int iters) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    float x = buf[i];
    if (((threadIdx.x / g) & 1) == 0) {
        for (int k = 0; k < iters; k++) x = fmaf(x, 1.0001f, 0.5f);
    } else {
        for (int k = 0; k < iters; k++) x = fmaf(x, -0.9999f, 1.25f);
    }
    buf[i] = x;
}

// One lane of each warp takes the other branch: a 31:1 split.
__global__ void one_out(float* buf, int iters) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    float x = buf[i];
    if ((threadIdx.x & 31) != 0) {
        for (int k = 0; k < iters; k++) x = fmaf(x, 1.0001f, 0.5f);
    } else {
        for (int k = 0; k < iters; k++) x = fmaf(x, -0.9999f, 1.25f);
    }
    buf[i] = x;
}

int main() {
    device_header();
    const int N = 1 << 22, IT = 4096;
    float* buf;
    CK(cudaMalloc(&buf, N * sizeof(float)));
    CK(cudaMemset(buf, 0, N * sizeof(float)));
    std::printf("table\tgroup\ng\tms\n");
    for (int g = 1; g <= 128; g <<= 1) {
        float ms = time_ms([&] { branchy<<<N / 256, 256>>>(buf, g, IT); }, 11, 2);
        std::printf("%d\t%.3f\n", g, ms);
    }
    std::printf("table\tsplit\nsplit\tms\n");
    float ms16 = time_ms([&] { branchy<<<N / 256, 256>>>(buf, 16, IT); }, 11, 2);
    float ms31 = time_ms([&] { one_out<<<N / 256, 256>>>(buf, IT); }, 11, 2);
    float ms32 = time_ms([&] { branchy<<<N / 256, 256>>>(buf, 256, IT); }, 11, 2);
    std::printf("16:16\t%.3f\n31:1\t%.3f\n32:0\t%.3f\n", ms16, ms31, ms32);
    return 0;
}
