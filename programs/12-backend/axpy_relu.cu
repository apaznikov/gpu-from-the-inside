// Chapter 12: what a backend emits. A fused y = relu(a * x + y) kernel; the run
// records its PTX (the virtual ISA) and its SASS (the machine code for sm_75).
__global__ void axpy_relu(int n, float a, const float* __restrict__ x, float* __restrict__ y) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i < n) y[i] = fmaxf(a * x[i] + y[i], 0.0f);
}
