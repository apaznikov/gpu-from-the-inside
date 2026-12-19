# Assignment harnesses (see README.md).
#   make NAME                      build NAME/test from NAME/NAME.cu (the file you edit)
#   make                           build all six
#   make solutions SOLUTIONS=DIR   build DIR/NAME/test from DIR/NAME/NAME.cu, for every NAME
#   make grade NAME=n SRC=file OUT=binary   build one harness from any file
# ARCH defaults to the GPU of this machine; set it for another one, e.g. make ARCH=sm_86.
# Every target is rebuilt every time, so a binary built from another file is never reused.
ARCH ?= native
NVCC ?= nvcc
export ARCH NVCC
NAMES = transpose reduce sgemm scan softmax overlap
all: $(NAMES)
$(NAMES):
	./build.sh $@ $@/$@.cu $@/test
solutions:
	@test -n "$(SOLUTIONS)" || { echo "set SOLUTIONS=DIR"; exit 1; }
	@st=0; for n in $(NAMES); do ./build.sh $$n "$(SOLUTIONS)/$$n/$$n.cu" "$(SOLUTIONS)/$$n/test" || st=1; done; exit $$st
grade:
	./build.sh "$(NAME)" "$(SRC)" "$(OUT)"
clean:
	rm -f $(NAMES:%=%/test) $(NAMES:%=%/test.student.o) $(NAMES:%=%/test.harness.o)
.PHONY: all solutions grade clean $(NAMES)
