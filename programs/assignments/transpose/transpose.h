// The function the transpose harness calls (implemented in transpose.cu).
#pragma once
// out (cols x rows) = transpose of in (rows x cols), both row-major float, in GPU memory.
void transpose(const float* in, float* out, int rows, int cols);
