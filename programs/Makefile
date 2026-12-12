# Build every course benchmark for the recording GPU (Turing, sm_75 by default).
ARCH ?= sm_75
NVCC ?= nvcc
FLAGS = -O3 -std=c++17 -arch=$(ARCH) -lineinfo
BIN = 01-workers/saxpy 02-warp/divergence 03-coalescing/stride 04-banks/banks 05-reduction/reduce \
      06-matmul/matmul 07-tensor/tensor 08-fusion/fusion 10-async/streams 11-attention/attention 13-races/races
all: $(BIN) 12-backend/axpy_relu.ptx 12-backend/axpy_relu.cubin
%: %.cu common/bench.cuh
	$(NVCC) $(FLAGS) -o $@ $< -lcublas
12-backend/axpy_relu.ptx: 12-backend/axpy_relu.cu
	$(NVCC) -O3 -arch=$(ARCH) -ptx -o $@ $<
12-backend/axpy_relu.cubin: 12-backend/axpy_relu.cu
	$(NVCC) -O3 -arch=$(ARCH) -cubin -o $@ $<
clean:
	rm -f $(BIN) 12-backend/*.ptx 12-backend/*.cubin
