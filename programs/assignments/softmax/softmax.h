// The function the softmax harness calls (implemented in softmax.cu).
#pragma once
// For each row r of a rows x cols row-major float matrix in GPU memory:
//   out[r][j] = exp(in[r][j] - m) / sum_k exp(in[r][k] - m),  m = max_k in[r][k].
void softmax_rows(const float* in, float* out, int rows, int cols);
