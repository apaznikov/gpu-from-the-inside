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

# Programs added after the 2026-12-12 run: `make extra`. cuSPARSE, cuBLASLt, CUB, Thrust and
# NCCL come with the CUDA devel image (NCCL from NVIDIA's package repository); CUTLASS is
# header-only, from the release tag below, in CUTLASS_DIR (`make cutlass` fetches it there).
CUTLASS_TAG ?= v3.5.1
CUTLASS_DIR ?= cutlass
EXTRA = 05-reduction/occupancy 06-matmul/libraries 10-async/unified 13-races/oob 14-patterns/scan \
        14-patterns/histogram 14-patterns/stencil 14-patterns/spmv 14-patterns/thrust 15-multigpu/p2p \
        15-multigpu/allreduce
extra: $(EXTRA)
	$(MAKE) -C assignments ARCH=$(ARCH) NVCC=$(NVCC)
05-reduction/occupancy: 05-reduction/occupancy.cu 05-reduction/reduce.cu common/bench.cuh
	$(NVCC) $(FLAGS) -o $@ $<
14-patterns/thrust: 14-patterns/thrust.cu 05-reduction/reduce.cu common/bench.cuh
	$(NVCC) $(FLAGS) -o $@ $<
14-patterns/spmv: 14-patterns/spmv.cu common/bench.cuh
	$(NVCC) $(FLAGS) -o $@ $< -lcusparse
15-multigpu/allreduce: 15-multigpu/allreduce.cu common/bench.cuh
	$(NVCC) $(FLAGS) -o $@ $< -lnccl
06-matmul/libraries: 06-matmul/libraries.cu 06-matmul/matmul.cu common/bench.cuh $(CUTLASS_DIR)/include/cutlass/version.h
	$(NVCC) $(FLAGS) --expt-relaxed-constexpr -I$(CUTLASS_DIR)/include -o $@ $< -lcublas -lcublasLt
$(CUTLASS_DIR)/include/cutlass/version.h:
	git clone --depth 1 --branch $(CUTLASS_TAG) https://github.com/NVIDIA/cutlass.git $(CUTLASS_DIR)
cutlass: $(CUTLASS_DIR)/include/cutlass/version.h
clean-extra:
	rm -f $(EXTRA)
	$(MAKE) -C assignments clean
.PHONY: all clean extra cutlass clean-extra
