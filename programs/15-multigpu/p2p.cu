// Chapter 15: copies between GPUs.
// (1) cudaDeviceCanAccessPeer for every ordered pair of the visible GPUs;
// (2) cudaMemcpyPeerAsync bandwidth, 1 MiB to 1 GiB, for the pairs given on the command line
//     (e.g. "0-1:PIX 0-4:NODE", with the link type that `nvidia-smi topo -m` shows), with peer
//     access disabled (the driver stages the copy through host memory) and, where the pair
//     allows it, enabled (the copy goes directly over PCIe);
// (3) pinned host-to-device bandwidth of each GPU of those pairs, the PCIe ceiling.
// GPUs are numbered in PCI bus order, the order nvidia-smi uses.
#include "../common/bench.cuh"
#include <cstdint>
#include <cstring>
#include <string>

__global__ void fill(uint32_t* p, size_t n) {
  for (size_t i = blockIdx.x * (size_t)blockDim.x + threadIdx.x; i < n; i += (size_t)gridDim.x * blockDim.x)
    p[i] = uint32_t(i * 2654435761u);
}

int main(int argc, char** argv) {
  setenv("CUDA_DEVICE_ORDER", "PCI_BUS_ID", 1);  // before the first CUDA call
  device_header();
  int nd = 0;
  CK(cudaGetDeviceCount(&nd));
  std::printf("table\tdevices\ndevice\tname\tpci_bus\n");
  for (int d = 0; d < nd; d++) {
    cudaDeviceProp p;
    CK(cudaGetDeviceProperties(&p, d));
    std::printf("%d\t%s\t%02x:%02x\n", d, p.name, p.pciBusID, p.pciDeviceID);
  }
  std::printf("table\tcan_access_peer\nsrc\tdst\tcan_access\n");
  for (int s = 0; s < nd; s++)
    for (int d = 0; d < nd; d++)
      if (s != d) {
        int c = 0;
        CK(cudaDeviceCanAccessPeer(&c, s, d));
        std::printf("%d\t%d\t%d\n", s, d, c);
      }
  const size_t MAXB = size_t(1) << 30;
  int failures = 0;
  std::printf("table\tpeer_copy\nsrc\tdst\tlink\tpeer_access\tbytes\tms\tgbps\tcheck\n");
  std::vector<int> used;
  for (int a = 1; a < argc; a++) {
    int s = -1, d = -1;
    char link[16] = "";
    if (std::sscanf(argv[a], "%d-%d:%15s", &s, &d, link) != 3 || s < 0 || d < 0 || s >= nd || d >= nd || s == d) {
      std::fprintf(stderr, "bad pair '%s' (want SRC-DST:LINK with %d GPUs)\n", argv[a], nd);
      return 1;
    }
    used.push_back(s);
    used.push_back(d);
    uint32_t *src, *dst;
    CK(cudaSetDevice(s));
    CK(cudaMalloc(&src, MAXB));
    fill<<<1024, 256>>>(src, MAXB / 4);
    CK(cudaDeviceSynchronize());
    cudaStream_t st;
    CK(cudaStreamCreate(&st));
    CK(cudaSetDevice(d));
    CK(cudaMalloc(&dst, MAXB));
    int can = 0;
    CK(cudaDeviceCanAccessPeer(&can, s, d));
    for (int peer = 0; peer <= 1; peer++) {
      if (peer) {
        if (!can) { std::printf("%d\t%d\t%s\ton\tn/a\tn/a\tn/a\tnot_supported\n", s, d, link); continue; }
        CK(cudaSetDevice(s)); CK(cudaDeviceEnablePeerAccess(d, 0));
        CK(cudaSetDevice(d)); CK(cudaDeviceEnablePeerAccess(s, 0));
      }
      CK(cudaSetDevice(s));
      for (size_t bytes = size_t(1) << 20; bytes <= MAXB; bytes <<= 2) {
        CK(cudaSetDevice(d));
        CK(cudaMemset(dst, 0, bytes));
        CK(cudaSetDevice(s));
        cudaEvent_t e0, e1;
        CK(cudaEventCreate(&e0));
        CK(cudaEventCreate(&e1));
        std::vector<float> t;
        for (int rep = 0; rep < 8; rep++) {  // one warm-up, seven timed
          CK(cudaEventRecord(e0, st));
          CK(cudaMemcpyPeerAsync(dst, d, src, s, bytes, st));
          CK(cudaEventRecord(e1, st));
          CK(cudaEventSynchronize(e1));
          float ms;
          CK(cudaEventElapsedTime(&ms, e0, e1));
          if (rep) t.push_back(ms);
        }
        CK(cudaEventDestroy(e0));
        CK(cudaEventDestroy(e1));
        std::sort(t.begin(), t.end());
        float ms = t[t.size() / 2];
        // Check the first and the last MiB that arrived.
        const size_t w = (size_t(1) << 20) / 4, nw = bytes / 4;
        std::vector<uint32_t> head(w), tail(w);
        CK(cudaMemcpy(head.data(), dst, w * 4, cudaMemcpyDeviceToHost));
        CK(cudaMemcpy(tail.data(), dst + nw - w, w * 4, cudaMemcpyDeviceToHost));
        bool ok = true;
        for (size_t i = 0; i < w; i++)
          ok = ok && head[i] == uint32_t(i * 2654435761u) && tail[i] == uint32_t((nw - w + i) * 2654435761u);
        failures += !ok;
        std::printf("%d\t%d\t%s\t%s\t%zu\t%.4f\t%.2f\t%s\n", s, d, link, peer ? "on" : "off", bytes, ms,
                    bytes / ms / 1e6, ok ? "ok" : "WRONG");
      }
      if (peer) {
        CK(cudaSetDevice(s)); CK(cudaDeviceDisablePeerAccess(d));
        CK(cudaSetDevice(d)); CK(cudaDeviceDisablePeerAccess(s));
      }
    }
    CK(cudaSetDevice(s)); CK(cudaStreamDestroy(st)); CK(cudaFree(src));
    CK(cudaSetDevice(d)); CK(cudaFree(dst));
  }
  std::sort(used.begin(), used.end());
  used.erase(std::unique(used.begin(), used.end()), used.end());
  std::printf("table\thost_to_device\ndevice\tbytes\tms\tgbps\n");
  const size_t HB = size_t(256) << 20;
  void* hp;
  CK(cudaMallocHost(&hp, HB));
  std::memset(hp, 1, HB);
  for (int d : used) {
    CK(cudaSetDevice(d));
    void* dp;
    CK(cudaMalloc(&dp, HB));
    float ms = time_ms([&] { CK(cudaMemcpyAsync(dp, hp, HB, cudaMemcpyHostToDevice)); }, 7, 1);
    std::printf("%d\t%zu\t%.3f\t%.2f\n", d, HB, ms, HB / ms / 1e6);
    CK(cudaFree(dp));
  }
  CK(cudaFreeHost(hp));
  if (failures) std::fprintf(stderr, "%d copies were wrong\n", failures);
  return failures ? 3 : 0;
}
