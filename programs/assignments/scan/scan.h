// The function the scan harness calls (implemented in scan.cu).
#pragma once
#include <cstddef>
constexpr size_t SCRATCH_BYTES = size_t(64) << 20;  // size of the scratch buffer the harness passes
// out[i] = in[0] + ... + in[i] for 0 <= i < n (int32, GPU memory); `scratch` is a GPU buffer
// of SCRATCH_BYTES bytes.
void inclusive_scan(const int* in, int* out, int n, void* scratch);
