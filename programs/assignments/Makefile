# Build the assignment harnesses: `make NAME` builds NAME/test from NAME/test.cu and the
# starter NAME/NAME.cu (the file you edit); run it as ./NAME/test. It exits 0 on PASS.
# `make solutions SOLUTIONS=DIR` builds NAME/test-solution from DIR/NAME/NAME.cu instead.
ARCH ?= sm_75
NVCC ?= nvcc
FLAGS = -O3 -std=c++17 -arch=$(ARCH) -lineinfo
NAMES = transpose reduce sgemm scan softmax overlap
LIBS_sgemm = -lcublas
all: $(NAMES)
solutions: $(NAMES:%=%/test-solution)
define build
$(1): $(1)/test
$(1)/test: $(1)/test.cu $(1)/$(1).cu common/harness.cuh ../common/bench.cuh
	$$(NVCC) $$(FLAGS) -o $$@ $$< $$(LIBS_$(1))
$(1)/test-solution: $(1)/test.cu $$(SOLUTIONS)/$(1)/$(1).cu common/harness.cuh ../common/bench.cuh
	$$(NVCC) $$(FLAGS) -DSTUDENT='"$$(abspath $$(SOLUTIONS))/$(1)/$(1).cu"' -o $$@ $$< $$(LIBS_$(1))
endef
$(foreach n,$(NAMES),$(eval $(call build,$(n))))
clean:
	rm -f $(NAMES:%=%/test) $(NAMES:%=%/test-solution)
.PHONY: all solutions clean $(NAMES)
