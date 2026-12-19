#!/bin/sh
# Record the programs added after the 2026-12-12 run into runs/<date>/. Run inside the CUDA
# container (container.sh), from the programs/ directory, after `make extra`:
#   ./run-extra.sh single   with one GPU in the container: every single-GPU program, the
#                           memory checker, and the assignment harnesses (the starter must
#                           FAIL; a reference solution, when built as test-solution, must PASS);
#   ./run-extra.sh multi    with all eight GPUs in the container: peer copies and all-reduce;
#   ./run-extra.sh sums     after both: SHA256SUMS over every record file and PREREG.md.
# A program's standard output goes to <dir>_<program>.tsv, its standard error and exit status
# to the .err beside it. Output whose non-zero exit is expected (the memory checker, the
# starters) goes to .txt files with the exit status as their last line.
set -eu
mode=${1:?single, multi or sums}
out=../runs/${RUN_DATE:?set RUN_DATE}
mkdir -p "$out"
failed=0
record() {  # record NAME CMD...: stdout to NAME.tsv, stderr and the exit status to NAME.err
  name=$1; shift
  [ -x "$1" ] || { echo "missing $1: run make extra first" >&2; exit 1; }
  echo "== $name"
  rc=0
  "$@" > "$out/$name.tsv" 2> "$out/$name.err" || rc=$?
  echo "exit $rc" >> "$out/$name.err"
  [ "$rc" -eq 0 ] || { echo "$name exited with $rc" >&2; failed=1; }
}
text() {  # text NAME CMD...: stdout and stderr together to NAME.txt, then the exit status
  name=$1; shift
  echo "== $name"
  rc=0
  "$@" > "$out/$name.txt" 2>&1 || rc=$?
  echo "exit $rc" >> "$out/$name.txt"
}
# The GPUs as this part of the run starts, without the lines that name one physical card.
smi() { nvidia-smi -q | sed -e '/GPU UUID/d' -e '/Serial Number/d' > "$out/$1"; }
case $mode in
single)
  nvcc --version > "$out/nvcc-extra.txt"
  smi nvidia-smi-single.txt
  record 05-reduction_occupancy ./05-reduction/occupancy
  record 06-matmul_libraries ./06-matmul/libraries
  record 10-async_unified ./10-async/unified
  record 13-races_oob ./13-races/oob
  text 13-races_memcheck compute-sanitizer --tool memcheck ./13-races/oob
  for p in scan histogram stencil spmv thrust; do record "14-patterns_$p" "./14-patterns/$p"; done
  for a in transpose reduce sgemm scan softmax overlap; do
    text "assignments_${a}_starter" "./assignments/$a/test"
    if [ -x "./assignments/$a/test-solution" ]; then text "assignments_${a}_reference" "./assignments/$a/test-solution"; fi
  done
  ;;
multi)
  smi nvidia-smi-multi.txt
  nvidia-smi topo -m | sed 's/\x1b\[[0-9;]*m//g' > "$out/15-multigpu_topo.txt"
  # Pairs under one PCIe switch (PIX) and across switches (NODE), as `nvidia-smi topo -m` shows.
  record 15-multigpu_p2p ./15-multigpu/p2p 0-1:PIX 4-5:PIX 0-4:NODE 3-7:NODE
  record 15-multigpu_allreduce_2pix ./15-multigpu/allreduce 0,1
  record 15-multigpu_allreduce_2node ./15-multigpu/allreduce 0,4
  record 15-multigpu_allreduce_4 ./15-multigpu/allreduce 0,1,2,3
  record 15-multigpu_allreduce_8 ./15-multigpu/allreduce 0,1,2,3,4,5,6,7
  # Which transport NCCL picked, from its own log, on a short run (up to 8 MiB).
  NCCL_DEBUG=INFO NCCL_DEBUG_SUBSYS=INIT,GRAPH NCCL_DEBUG_FILE="$out/15-multigpu_nccl-info-8.txt" \
    ./15-multigpu/allreduce 0,1,2,3,4,5,6,7 8388608 > /dev/null 2>&1 || failed=1
  ;;
sums)
  cd "$out"
  sha256sum PREREG.md *.tsv *.err *.txt > SHA256SUMS
  ;;
*) echo "mode is single, multi or sums" >&2; exit 1 ;;
esac
exit "$failed"
