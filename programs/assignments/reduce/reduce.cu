// Assignment: a sum reduction that reaches a bandwidth target (chapter 5).
// reduce_sum returns the sum of n floats that live in GPU memory; n can be any positive
// number, not only a power of two.
//
// The sum reads every float once and does almost no arithmetic, so its speed is the rate at
// which it reads memory. Chapter 5 goes from the first version to one that reads at about
// the copy rate: work out which of its steps you need. `scratch` is a GPU buffer of
// SCRATCH_FLOATS floats for partial sums; the result must be back on the host when
// reduce_sum returns.
//
// Build and test:   make reduce   (in programs/assignments)
// The harness checks the sum on several sizes and passes when summing 2^26 floats reads at
// TARGET (in test.cu) of the device-to-device copy rate or faster.
// Do not call a library (CUB, Thrust, cuBLAS); keep the signature of reduce_sum.

constexpr int SCRATCH_FLOATS = 1 << 20;

__global__ void reduce_kernel(const float* in, int n, float* partial) {
  // TODO: each block adds up its share of `in` and writes one partial sum.
}

float reduce_sum(const float* in, int n, float* scratch) {
  // TODO: launch reduce_kernel (and whatever reduces the partial sums), then copy the
  // result to the host and return it.
  return 0.0f;
}
