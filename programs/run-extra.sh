#!/bin/sh
# Record the programs added after the 2026-12-12 run into runs/<date>/. Run inside the CUDA
# container (container.sh), from the programs/ directory, after `make extra`:
#   ./run-extra.sh single   with one GPU in the container: every single-GPU program and the
#                           memory checker;
#   ./run-extra.sh assign   with one GPU: each assignment harness built (assignments/build.sh)
#                           and run on the starter, which must FAIL, and on every other file
#                           found for it under $SOLUTIONS (default /sol): DIR/NAME/NAME.cu, a
#                           reference that must PASS, DIR/cheats/NAME/*.cu, cheats that must
#                           FAIL, and DIR/controls/NAME/*.cu, other correct solutions that must
#                           PASS; set ARCH for the build (default native);
#   ./run-extra.sh multi    with two or more GPUs in the container (their number from NGPUS,
#                           which container.sh sets, or from nvidia-smi): peer copies and
#                           all-reduce on the pairs and groups that number allows;
#   ./run-extra.sh sums     at the end: SHA256SUMS over every record file and PREREG.md.
# A program's standard output goes to <dir>_<program>.tsv, its standard error and exit status
# to the .err beside it. Output whose non-zero exit is expected (the memory checker, the
# starters) goes to .txt files with the exit status as their last line.
set -eu
mode=${1:?single, assign, multi or sums}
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
  # The chapter-6 program once more, with its error check that keeps a NaN (fixed after 12-12).
  record 06-matmul_matmul-recheck ./06-matmul/matmul
  record 10-async_unified ./10-async/unified
  record 13-races_oob ./13-races/oob
  text 13-races_memcheck compute-sanitizer --tool memcheck ./13-races/oob
  for p in scan histogram stencil spmv thrust; do record "14-patterns_$p" "./14-patterns/$p"; done
  ;;
assign)
  sol=${SOLUTIONS:-/sol}
  bin=$(mktemp -d)
  smi nvidia-smi-assign.txt
  # One .txt per variant: the build's output and exit status, then (if it built) the
  # harness's output and exit status.
  variant() {  # variant NAME LABEL SOURCE
    f="$out/assignments_$1_$2.txt"
    echo "== assignments_$1_$2"
    rc=0
    (cd assignments && ./build.sh "$1" "$3" "$bin/$1-$2") > "$f" 2>&1 || rc=$?
    echo "build exit $rc" >> "$f"
    [ "$rc" -eq 0 ] || return 0
    rc=0
    "$bin/$1-$2" >> "$f" 2>&1 || rc=$?
    echo "exit $rc" >> "$f"
  }
  for a in transpose reduce sgemm scan softmax overlap; do
    variant "$a" starter "$PWD/assignments/$a/$a.cu"
    if [ -f "$sol/$a/$a.cu" ]; then variant "$a" reference "$sol/$a/$a.cu"; fi
    for c in "$sol/cheats/$a"/*.cu; do
      if [ -f "$c" ]; then variant "$a" "cheat-$(basename "$c" .cu)" "$c"; fi
    done
    for c in "$sol/controls/$a"/*.cu; do
      if [ -f "$c" ]; then variant "$a" "control-$(basename "$c" .cu)" "$c"; fi
    done
  done
  rm -rf "$bin"
  ;;
multi)
  n=${NGPUS:-$(nvidia-smi -L | grep -c '^GPU')}
  [ "$n" -ge 2 ] || { echo "multi needs at least two GPUs, found $n" >&2; exit 1; }
  smi nvidia-smi-multi.txt
  nvidia-smi topo -m | sed 's/\x1b\[[0-9;]*m//g' > "$out/15-multigpu_topo.txt"
  # The link between GPUs $1 and $2 as `nvidia-smi topo -m` names it (PIX, NODE, SYS, NV2, ...).
  link() { awk -v row="GPU$1" -v col=$(($2 + 2)) '$0 ~ ("^" row "[ \t]") { print $col }' "$out/15-multigpu_topo.txt"; }
  lower() { echo "$1" | tr 'A-Z' 'a-z'; }
  half=$((n / 2))
  # Pairs: GPUs 0 and 1, and GPU 0 with the first GPU of the second half (on the recording
  # host the two are under one PCIe switch and across switches); with eight GPUs also 4-5 and 3-7.
  pairs="0-1:$(link 0 1)"
  [ "$n" -ge 4 ] && pairs="$pairs 0-$half:$(link 0 $half)"
  [ "$n" -ge 8 ] && pairs="0-1:$(link 0 1) 4-5:$(link 4 5) 0-4:$(link 0 4) 3-7:$(link 3 7)"
  # shellcheck disable=SC2086
  record 15-multigpu_p2p ./15-multigpu/p2p $pairs
  record "15-multigpu_allreduce_2$(lower "$(link 0 1)")" ./15-multigpu/allreduce 0,1
  if [ "$n" -ge 4 ] && [ "$(link 0 $half)" != "$(link 0 1)" ]; then
    record "15-multigpu_allreduce_2$(lower "$(link 0 $half)")" ./15-multigpu/allreduce "0,$half"
  fi
  all=$(seq -s, 0 $((n - 1)))
  [ "$n" -ge 4 ] && record 15-multigpu_allreduce_4 ./15-multigpu/allreduce 0,1,2,3
  [ "$n" -ge 8 ] && record 15-multigpu_allreduce_8 ./15-multigpu/allreduce 0,1,2,3,4,5,6,7
  case $n in 2|4|8) ;; *) record "15-multigpu_allreduce_$n" ./15-multigpu/allreduce "$all" ;; esac
  # Which transport NCCL picked, from its own log, on a short run (up to 8 MiB) on every GPU.
  NCCL_DEBUG=INFO NCCL_DEBUG_SUBSYS=INIT,GRAPH NCCL_DEBUG_FILE="$out/15-multigpu_nccl-info-$n.txt" \
    ./15-multigpu/allreduce "$all" 8388608 > /dev/null 2>&1 || failed=1
  ;;
sums)
  cd "$out"
  set -- PREREG.md
  for f in *.tsv *.err *.txt; do if [ -f "$f" ]; then set -- "$@" "$f"; fi; done  # a run may lack a kind
  sha256sum "$@" > SHA256SUMS
  ;;
*) echo "mode is single, assign, multi or sums" >&2; exit 1 ;;
esac
exit "$failed"
