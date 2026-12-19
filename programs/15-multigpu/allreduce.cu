// Chapter 15: all-reduce (sum of float buffers) across GPUs, from one process.
// (1) NCCL ncclAllReduce on the GPUs given on the command line, e.g. "0,1" or "0,1,2,3",
//     buffers of 8 KiB to 1 GiB per GPU (or to the size given as a second argument);
// (2) with exactly two GPUs, also a naive host-staged all-reduce for contrast: each GPU
//     copies its buffer to pinned host memory, then copies the other GPU's buffer back
//     and adds it with a kernel.
// Bandwidths as nccl-tests define them (doc/PERFORMANCE.md there): algbw = S / t for a
// buffer of S bytes per GPU, and busbw = algbw * 2 (n - 1) / n for n GPUs, the rate each
// GPU's link must sustain in a ring all-reduce, comparable across n.
#include "../common/bench.cuh"
#include <nccl.h>
#include <chrono>
#include <string>

#define NC(x) do { ncclResult_t r_ = (x); if (r_ != ncclSuccess) { \
  std::fprintf(stderr, "NCCL error %s at %s:%d\n", ncclGetErrorString(r_), __FILE__, __LINE__); std::exit(2); } } while (0)

__global__ void init(float* p, size_t n, int rank) {
  for (size_t i = blockIdx.x * (size_t)blockDim.x + threadIdx.x; i < n; i += (size_t)gridDim.x * blockDim.x)
    p[i] = float(rank + 1 + int(i % 7));
}
__global__ void add(float* out, const float* a, const float* b, size_t n) {
  for (size_t i = blockIdx.x * (size_t)blockDim.x + threadIdx.x; i < n; i += (size_t)gridDim.x * blockDim.x)
    out[i] = a[i] + b[i];
}

int main(int argc, char** argv) {
  setenv("CUDA_DEVICE_ORDER", "PCI_BUS_ID", 1);  // before the first CUDA call
  if (argc != 2 && argc != 3) { std::fprintf(stderr, "usage: allreduce DEV,DEV[,...] [MAX_BYTES]\n"); return 1; }
  std::vector<int> dev;
  const std::string list = argv[1];
  for (size_t pos = 0;;) {
    size_t c = list.find(',', pos);
    dev.push_back(std::stoi(list.substr(pos, c - pos)));
    if (c == std::string::npos) break;
    pos = c + 1;
  }
  const int nd = int(dev.size());
  int count = 0;
  CK(cudaGetDeviceCount(&count));
  for (int d : dev)
    if (d < 0 || d >= count) { std::fprintf(stderr, "no GPU %d (%d visible)\n", d, count); return 1; }
  CK(cudaSetDevice(dev[0]));
  device_header();
  int nv = 0;
  NC(ncclGetVersion(&nv));
  std::printf("# nccl\t%d\n# gpus\t%d\n# devices\t%s\n", nv, nd, argv[1]);
  std::printf("# algbw\tbytes per GPU / time\n# busbw\talgbw * 2 (n - 1) / n\n");
  std::printf("table\tdevices\ndevice\tname\tpci_bus\n");
  for (int d : dev) {
    cudaDeviceProp p;
    CK(cudaGetDeviceProperties(&p, d));
    std::printf("%d\t%s\t%02x:%02x\n", d, p.name, p.pciBusID, p.pciDeviceID);
  }
  const size_t MAXB = argc == 3 ? std::stoull(argv[2]) : size_t(1) << 30, MAXN = MAXB / 4;  // 1 GiB by default
  std::vector<ncclComm_t> comm(nd);
  std::vector<cudaStream_t> st(nd);
  std::vector<float*> send(nd), recv(nd);
  NC(ncclCommInitAll(comm.data(), nd, dev.data()));
  for (int r = 0; r < nd; r++) {
    CK(cudaSetDevice(dev[r]));
    CK(cudaStreamCreate(&st[r]));
    CK(cudaMalloc(&send[r], MAXB));
    CK(cudaMalloc(&recv[r], MAXB));
    init<<<1024, 256, 0, st[r]>>>(send[r], MAXN, r);
  }
  auto sync_all = [&] {
    for (int r = 0; r < nd; r++) { CK(cudaSetDevice(dev[r])); CK(cudaStreamSynchronize(st[r])); }
  };
  sync_all();
  int failures = 0;
  // Every rank's first and last MiB (or the whole buffer when smaller) against the exact sum.
  auto check = [&](size_t n) {
    const size_t w = std::min(n, (size_t(1) << 20) / 4);
    std::vector<float> h(w);
    bool ok = true;
    for (int r = 0; r < nd; r++) {
      CK(cudaSetDevice(dev[r]));
      for (size_t start : {size_t(0), n - w}) {
        CK(cudaMemcpy(h.data(), recv[r] + start, w * 4, cudaMemcpyDeviceToHost));
        for (size_t i = 0; i < w; i++)
          ok = ok && h[i] == float(nd * (nd + 1) / 2 + nd * int((start + i) % 7));
      }
      CK(cudaMemset(recv[r], 0, n * 4));
    }
    failures += !ok;
    return ok;
  };
  // Median over 5 trials of the time per all-reduce; small buffers repeat inside a trial.
  auto measure = [&](size_t bytes, auto once) {
    int iters = int(std::max<size_t>(1, std::min<size_t>(50, (size_t(64) << 20) / bytes)));
    once(); sync_all();  // warm-up (NCCL sets up its connections on first use)
    std::vector<double> t;
    for (int trial = 0; trial < 5; trial++) {
      auto t0 = std::chrono::steady_clock::now();
      for (int i = 0; i < iters; i++) once();
      sync_all();
      t.push_back(std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t0).count() / iters);
    }
    std::sort(t.begin(), t.end());
    return t[2];
  };
  std::printf("table\tallreduce\nmethod\tgpus\tbytes\tms\talgbw_gbps\tbusbw_gbps\tcheck\n");
  auto row = [&](const char* method, size_t bytes, double ms) {
    bool ok = check(bytes / 4);
    double alg = bytes / ms / 1e6;
    std::printf("%s\t%d\t%zu\t%.4f\t%.2f\t%.2f\t%s\n", method, nd, bytes, ms, alg, alg * 2.0 * (nd - 1) / nd,
                ok ? "ok" : "WRONG");
  };
  for (size_t bytes = 8 << 10; bytes <= MAXB; bytes <<= 1) {
    size_t n = bytes / 4;
    double ms = measure(bytes, [&] {
      NC(ncclGroupStart());
      for (int r = 0; r < nd; r++) NC(ncclAllReduce(send[r], recv[r], n, ncclFloat, ncclSum, comm[r], st[r]));
      NC(ncclGroupEnd());
    });
    row("nccl", bytes, ms);
  }
  if (nd == 2) {
    std::vector<float*> host(2), tmp(2);
    for (int r = 0; r < 2; r++) {
      CK(cudaSetDevice(dev[r]));
      CK(cudaMallocHost(&host[r], MAXB));
      CK(cudaMalloc(&tmp[r], MAXB));
    }
    for (size_t bytes = 8 << 10; bytes <= MAXB; bytes <<= 1) {
      size_t n = bytes / 4;
      double ms = measure(bytes, [&] {
        for (int r = 0; r < 2; r++) {  // both GPUs copy down at the same time
          CK(cudaSetDevice(dev[r]));
          CK(cudaMemcpyAsync(host[r], send[r], bytes, cudaMemcpyDeviceToHost, st[r]));
        }
        sync_all();  // the host must hold both halves before either GPU reads the other's
        for (int r = 0; r < 2; r++) {
          CK(cudaSetDevice(dev[r]));
          CK(cudaMemcpyAsync(tmp[r], host[1 - r], bytes, cudaMemcpyHostToDevice, st[r]));
          add<<<1024, 256, 0, st[r]>>>(recv[r], send[r], tmp[r], n);
        }
      });
      row("host_staged", bytes, ms);
    }
    for (int r = 0; r < 2; r++) { CK(cudaFreeHost(host[r])); CK(cudaSetDevice(dev[r])); CK(cudaFree(tmp[r])); }
  }
  for (int r = 0; r < nd; r++) NC(ncclCommDestroy(comm[r]));
  if (failures) std::fprintf(stderr, "%d all-reduces were wrong\n", failures);
  return failures ? 3 : 0;
}
