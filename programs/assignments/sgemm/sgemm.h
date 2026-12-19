// The function the SGEMM harness calls (implemented in sgemm.cu).
#pragma once
// C = A * B for n x n row-major float matrices in GPU memory; n is a multiple of 64.
void sgemm(const float* A, const float* B, float* C, int n);
