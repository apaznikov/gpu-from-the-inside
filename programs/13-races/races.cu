// Chapter 13: data races. (1) a counter incremented with += by a million threads,
// against atomicAdd; (2) a block reverse in shared memory with and without the barrier.
#include "../common/bench.cuh"

__global__ void count_plain(int* c) { *c += 1; }
__global__ void count_atomic(int* c) { atomicAdd(c, 1); }
__global__ void reverse(int* d, bool barrier) {
    __shared__ int s[256];
    int t = threadIdx.x;
    s[t] = d[blockIdx.x * 256 + t];
    if (barrier) __syncthreads();
    d[blockIdx.x * 256 + t] = s[255 - t];
}

int main(int argc, char** argv) {
    device_header();
    int* c;
    CK(cudaMalloc(&c, 4));
    std::printf("table\tcounter\nvariant\trun\tthreads\tresult\n");
    const int B = 4096, T = 256;
    for (int r = 0; r < 5; r++) {
        int h = 0;
        CK(cudaMemset(c, 0, 4)); count_plain<<<B, T>>>(c); CK(cudaMemcpy(&h, c, 4, cudaMemcpyDeviceToHost));
        std::printf("plain\t%d\t%d\t%d\n", r, B * T, h);
        CK(cudaMemset(c, 0, 4)); count_atomic<<<B, T>>>(c); CK(cudaMemcpy(&h, c, 4, cudaMemcpyDeviceToHost));
        std::printf("atomic\t%d\t%d\t%d\n", r, B * T, h);
    }
    const int NB = 2048, N = NB * 256;
    std::vector<int> in(N), out(N);
    for (int i = 0; i < N; i++) in[i] = i;
    int* d;
    CK(cudaMalloc(&d, N * 4));
    std::printf("table\treverse\nvariant\trun\twrong_elements\n");
    for (int barrier = 0; barrier <= 1; barrier++)
        for (int r = 0; r < 5; r++) {
            CK(cudaMemcpy(d, in.data(), N * 4, cudaMemcpyHostToDevice));
            reverse<<<NB, 256>>>(d, barrier);
            CK(cudaMemcpy(out.data(), d, N * 4, cudaMemcpyDeviceToHost));
            int bad = 0;
            for (int i = 0; i < N; i++) bad += out[i] != (i / 256) * 256 + 255 - i % 256;
            std::printf("%s\t%d\t%d\n", barrier ? "with_barrier" : "no_barrier", r, bad);
        }
    return 0;
}
