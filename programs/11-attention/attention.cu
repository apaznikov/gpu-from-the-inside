// Chapter 11: attention for one head, O = softmax(Q K^T / sqrt(d)) V, d = 64, FP32.
// "naive" writes the full L x L score matrix to global memory and reads it back;
// "flash" streams K and V through shared memory in tiles and keeps a running
// (online) softmax per query, so the score matrix never leaves the chip.
#include "../common/bench.cuh"
#include <cmath>
constexpr int D = 64;

__global__ void scores(const float* Q, const float* K, float* S, int L, float sc) {
    int j = blockIdx.x * blockDim.x + threadIdx.x, i = blockIdx.y;
    if (j >= L) return;
    float acc = 0;
    for (int k = 0; k < D; k++) acc += Q[i * D + k] * K[j * D + k];
    S[(size_t)i * L + j] = acc * sc;
}
__global__ void softmax_rows(float* S, int L) {  // one block per row
    __shared__ float red[256];
    float* r = S + (size_t)blockIdx.x * L;
    float m = -INFINITY;
    for (int j = threadIdx.x; j < L; j += 256) m = fmaxf(m, r[j]);
    red[threadIdx.x] = m; __syncthreads();
    for (int s = 128; s > 0; s >>= 1) { if (threadIdx.x < s) red[threadIdx.x] = fmaxf(red[threadIdx.x], red[threadIdx.x + s]); __syncthreads(); }
    m = red[0]; __syncthreads();
    float sum = 0;
    for (int j = threadIdx.x; j < L; j += 256) { float e = __expf(r[j] - m); r[j] = e; sum += e; }
    red[threadIdx.x] = sum; __syncthreads();
    for (int s = 128; s > 0; s >>= 1) { if (threadIdx.x < s) red[threadIdx.x] += red[threadIdx.x + s]; __syncthreads(); }
    sum = red[0];
    for (int j = threadIdx.x; j < L; j += 256) r[j] /= sum;
}
__global__ void pv(const float* S, const float* V, float* O, int L) {  // one block per row, one thread per output column
    int i = blockIdx.x, c = threadIdx.x;
    float acc = 0;
    for (int j = 0; j < L; j++) acc += S[(size_t)i * L + j] * V[j * D + c];
    O[i * D + c] = acc;
}
constexpr int BR = 64, BC = 64;
__global__ void flash(const float* Q, const float* K, const float* V, float* O, int L, float sc) {
    __shared__ float k[BC][D + 1], v[BC][D];
    int i = blockIdx.x * BR + threadIdx.x;  // one thread per query row
    float q[D], o[D], m = -INFINITY, l = 0;
    for (int c = 0; c < D; c++) { q[c] = Q[i * D + c] * sc; o[c] = 0; }
    for (int t = 0; t < L; t += BC) {
        for (int x = threadIdx.x; x < BC * D; x += BR) { k[x / D][x % D] = K[(t + x / D) * D + x % D]; v[x / D][x % D] = V[(t + x / D) * D + x % D]; }
        __syncthreads();
        for (int j = 0; j < BC; j++) {
            float s = 0;
#pragma unroll
            for (int c = 0; c < D; c++) s += q[c] * k[j][c];
            float mn = fmaxf(m, s), corr = __expf(m - mn), p = __expf(s - mn);
            l = l * corr + p;
#pragma unroll
            for (int c = 0; c < D; c++) o[c] = o[c] * corr + p * v[j][c];
            m = mn;
        }
        __syncthreads();
    }
    for (int c = 0; c < D; c++) O[i * D + c] = o[c] / l;
}

int main() {
    device_header();
    std::printf("table\tattention\nL\tnaive_ms\tflash_ms\tscore_bytes\tmax_diff\n");
    const int LM = 8192;
    float *Q, *K, *V, *O1, *O2, *S;
    std::vector<float> h((size_t)LM * D);
    unsigned s = 7;
    for (auto& x : h) { s = s * 1664525u + 1013904223u; x = (s >> 8) / 16777216.f - .5f; }
    for (float** p : {&Q, &K, &V, &O1, &O2}) { CK(cudaMalloc(p, (size_t)LM * D * 4)); CK(cudaMemcpy(*p, h.data(), (size_t)LM * D * 4, cudaMemcpyHostToDevice)); }
    CK(cudaMalloc(&S, (size_t)LM * LM * 4));
    std::vector<float> a((size_t)LM * D), b((size_t)LM * D);
    for (int L = 512; L <= LM; L *= 2) {
        float sc = 1.f / std::sqrt((float)D);
        float mn = time_ms([&] { scores<<<dim3((L + 255) / 256, L), 256>>>(Q, K, S, L, sc); softmax_rows<<<L, 256>>>(S, L); pv<<<L, D>>>(S, V, O1, L); }, 7, 1);
        float mf = time_ms([&] { flash<<<L / BR, BR>>>(Q, K, V, O2, L, sc); }, 7, 1);
        CK(cudaMemcpy(a.data(), O1, (size_t)L * D * 4, cudaMemcpyDeviceToHost));
        CK(cudaMemcpy(b.data(), O2, (size_t)L * D * 4, cudaMemcpyDeviceToHost));
        double e = 0; for (size_t x = 0; x < (size_t)L * D; x++) e = std::fmax(e, std::fabs(a[x] - b[x]));
        std::printf("%d\t%.3f\t%.3f\t%lld\t%.2e\n", L, mn, mf, (long long)L * L * 4, e);
    }
    return 0;
}
