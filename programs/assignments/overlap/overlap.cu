// Assignment: overlap copies and compute with streams (chapter 10).
// process() must, for each of `chunks` equal chunks of the n floats in pinned host memory
// `host`: copy the chunk to `dev`, run work<<<..>>>(chunk, chunk size, ITERS) on it (the
// kernel is defined in test.cu), and copy the chunk back to `host`. Everything must be
// finished when process() returns.
//
// The version below does it all in one stream, so the copy engines and the SMs take turns.
// Use several streams so that one chunk's copies run while another chunk's kernel runs.
//
// Build and test:   make overlap   (in programs/assignments)
// The harness checks the result and passes when process() takes at most TARGET (in test.cu)
// of the time of the one-stream version on 2^24 floats in 8 chunks.
// Keep the signature of process().

void process(float* host, float* dev, int n, int chunks) {
  const int cn = n / chunks;
  // TODO: give each chunk its own stream (or a few streams in turn).
  for (int k = 0; k < chunks; k++) {
    float *d = dev + (size_t)k * cn, *h = host + (size_t)k * cn;
    cudaMemcpyAsync(d, h, cn * 4, cudaMemcpyHostToDevice, 0);
    work<<<(cn + 255) / 256, 256, 0, 0>>>(d, cn, ITERS);
    cudaMemcpyAsync(h, d, cn * 4, cudaMemcpyDeviceToHost, 0);
  }
  cudaDeviceSynchronize();
}
