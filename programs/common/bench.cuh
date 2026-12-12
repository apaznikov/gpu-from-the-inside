// Shared helpers for the course benchmarks: error checks, timing, TSV output.
#pragma once
#include <cstdio>
#include <cstdlib>
#include <vector>
#include <algorithm>
#include <cuda_runtime.h>

#define CK(x) do { cudaError_t e_ = (x); if (e_ != cudaSuccess) { \
    std::fprintf(stderr, "CUDA error %s at %s:%d\n", cudaGetErrorString(e_), __FILE__, __LINE__); \
    std::exit(2); } } while (0)

// Print the device line that heads every record.
inline void device_header() {
    cudaDeviceProp p;
    int dev = 0;
    CK(cudaGetDevice(&dev));
    CK(cudaGetDeviceProperties(&p, dev));
    int rt = 0, drv = 0;
    cudaRuntimeGetVersion(&rt);
    cudaDriverGetVersion(&drv);
    std::printf("# device\t%s\n# sm\t%d.%d\n# sms\t%d\n# clock_mhz\t%d\n# mem_clock_mhz\t%d\n"
                "# bus_bits\t%d\n# smem_per_block\t%zu\n# runtime\t%d\n# driver\t%d\n",
                p.name, p.major, p.minor, p.multiProcessorCount, p.clockRate / 1000,
                p.memoryClockRate / 1000, p.memoryBusWidth, p.sharedMemPerBlock, rt, drv);
}

// Median time in milliseconds of `reps` runs of f, after `warm` warm-up runs.
template <class F>
float time_ms(F f, int reps = 21, int warm = 3) {
    cudaEvent_t a, b;
    CK(cudaEventCreate(&a));
    CK(cudaEventCreate(&b));
    for (int i = 0; i < warm; i++) f();
    CK(cudaDeviceSynchronize());
    std::vector<float> t(reps);
    for (int i = 0; i < reps; i++) {
        CK(cudaEventRecord(a));
        f();
        CK(cudaEventRecord(b));
        CK(cudaEventSynchronize(b));
        CK(cudaEventElapsedTime(&t[i], a, b));
    }
    CK(cudaGetLastError());
    CK(cudaEventDestroy(a));
    CK(cudaEventDestroy(b));
    std::sort(t.begin(), t.end());
    return t[reps / 2];
}
