// Assignment: overlap copies and compute with streams (chapter 10).
// process() must, for each of `chunks` equal chunks of the n floats in pinned host memory
// `host`: copy the chunk to `dev`, run launch_work(chunk, chunk size, iters, stream) on it
// (the harness provides it), and copy the chunk back to `host`. Everything must be finished
// when process() returns.
//
// The version below does it all in one stream, so the copy engines and the SMs take turns.
// Use several streams so that one chunk's copies run while another chunk's kernel runs.
//
// Build and test (see README.md):   make overlap && ./overlap/test
// The harness first measures one chunk's copy in (h), kernel (k) and copy out (d) on this
// GPU, and chooses `iters` so that k is about h. It passes when process() takes at most
// TARGET times the time of a perfect pipeline, h + k + d + (chunks - 1) * max(h, k, d)
// (with one copy engine, the copies cannot overlap each other and the formula says so).
// Keep the signature of process() (overlap.h). Do not call a library: the build rejects a
// file that uses cuBLAS, CUB or Thrust.
#include "overlap.h"

void process(float* host, float* dev, int n, int chunks, int iters) {
  const int cn = n / chunks;
  // TODO: give each chunk its own stream (or a few streams in turn).
  for (int k = 0; k < chunks; k++) {
    float *d = dev + (size_t)k * cn, *h = host + (size_t)k * cn;
    cudaMemcpyAsync(d, h, cn * 4, cudaMemcpyHostToDevice, 0);
    launch_work(d, cn, iters, 0);
    cudaMemcpyAsync(h, d, cn * 4, cudaMemcpyDeviceToHost, 0);
  }
  cudaDeviceSynchronize();
}
