// Chapter 10: overlap of copies and compute. A buffer is split into chunks; each chunk
// is copied in, processed and copied out. One stream runs everything in order; four
// streams let the copy engines and the SMs work at the same time. Every operation is
// timed with events so the page can draw the timeline.
#include "../common/bench.cuh"

__global__ void work(float* d, int n, int iters) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i < n) { float x = d[i]; for (int k = 0; k < iters; k++) x = fmaf(x, 0.999f, 0.001f); d[i] = x; }
}

int main() {
    device_header();
    const int N = 1 << 24, CH = 8, CN = N / CH, IT = 2000;  // IT: kernel about as long as one copy
    float *h, *hp, *d;
    h = (float*)std::malloc(N * 4);
    CK(cudaMallocHost(&hp, N * 4));
    CK(cudaMalloc(&d, N * 4));
    for (int i = 0; i < N; i++) h[i] = hp[i] = 1.f;
    std::printf("table\tcopy\nmemory\tdirection\tms\tgbps\n");
    float a = time_ms([&] { CK(cudaMemcpy(d, h, N * 4, cudaMemcpyHostToDevice)); }, 7, 1);
    float b = time_ms([&] { CK(cudaMemcpy(d, hp, N * 4, cudaMemcpyHostToDevice)); }, 7, 1);
    float c = time_ms([&] { CK(cudaMemcpy(hp, d, N * 4, cudaMemcpyDeviceToHost)); }, 7, 1);
    std::printf("pageable\th2d\t%.3f\t%.2f\npinned\th2d\t%.3f\t%.2f\npinned\td2h\t%.3f\t%.2f\n",
                a, N * 4.0 / a / 1e6, b, N * 4.0 / b / 1e6, c, N * 4.0 / c / 1e6);
    std::printf("table\ttimeline\nstreams\tchunk\top\tstart_ms\tend_ms\n");
    for (int ns : {1, 4}) {
        cudaStream_t s[4];
        for (int i = 0; i < ns; i++) CK(cudaStreamCreate(&s[i]));
        cudaEvent_t t0, ev[CH][4];
        CK(cudaEventCreate(&t0));
        for (auto& r : ev) for (auto& e : r) CK(cudaEventCreate(&e));
        for (int rep = 0; rep < 2; rep++) {  // the first pass warms up, the second is recorded
            CK(cudaDeviceSynchronize());
            CK(cudaEventRecord(t0));
            for (int k = 0; k < CH; k++) {
                cudaStream_t st = s[k % ns];
                float *dp = d + k * CN, *hk = hp + k * CN;
                CK(cudaEventRecord(ev[k][0], st));
                CK(cudaMemcpyAsync(dp, hk, CN * 4, cudaMemcpyHostToDevice, st));
                CK(cudaEventRecord(ev[k][1], st));
                work<<<CN / 256, 256, 0, st>>>(dp, CN, IT);
                CK(cudaEventRecord(ev[k][2], st));
                CK(cudaMemcpyAsync(hk, dp, CN * 4, cudaMemcpyDeviceToHost, st));
                CK(cudaEventRecord(ev[k][3], st));
            }
            CK(cudaDeviceSynchronize());
        }
        const char* ops[3] = {"h2d", "kernel", "d2h"};
        for (int k = 0; k < CH; k++)
            for (int o = 0; o < 3; o++) {
                float x, y;
                CK(cudaEventElapsedTime(&x, t0, ev[k][o]));
                CK(cudaEventElapsedTime(&y, t0, ev[k][o + 1]));
                std::printf("%d\t%d\t%s\t%.3f\t%.3f\n", ns, k, ops[o], x, y);
            }
    }
    return 0;
}
