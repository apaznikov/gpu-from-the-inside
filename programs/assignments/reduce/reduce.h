// The function the reduction harness calls (implemented in reduce.cu).
#pragma once
constexpr int SCRATCH_FLOATS = 1 << 20;  // size of the scratch buffer the harness passes
// The sum of the n floats at `in` (GPU memory), returned to the host. `scratch` is a GPU
// buffer of SCRATCH_FLOATS floats for partial sums.
float reduce_sum(const float* in, int n, float* scratch);
