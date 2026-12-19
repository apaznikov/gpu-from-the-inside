// The functions shared by the overlap harness and overlap.cu.
#pragma once
#include <cuda_runtime.h>
// Provided by the harness: runs the work kernel on n floats at d, `iters` iterations per
// element, in stream s.
void launch_work(float* d, int n, int iters, cudaStream_t s);
// Implemented in overlap.cu: for each of `chunks` equal chunks of the n floats at `host`
// (pinned host memory), copy the chunk to `dev`, run launch_work on it with `iters`, and copy
// it back to `host`. Everything must be finished when process() returns.
void process(float* host, float* dev, int n, int chunks, int iters);
