#!/bin/sh
# Record one run of every benchmark into runs/<date>/. Run inside the CUDA container,
# from the programs/ directory, with the GPU chosen by CUDA_VISIBLE_DEVICES, after make.
# It stops if a program or a compiler output is missing; a benchmark that exits non-zero is
# recorded (its .err ends with "exit N") and makes the script exit 1 at the end.
set -eu
out=../runs/${RUN_DATE:?set RUN_DATE}
mkdir -p "$out"
nvcc --version > "$out/nvcc.txt"
# The GPU as the run starts. The UUID line is dropped: it names one physical card.
nvidia-smi -q > "$out/nvidia-smi.txt"
sed -i '/GPU UUID/d' "$out/nvidia-smi.txt"
failed=0
for b in 01-workers/saxpy 02-warp/divergence 03-coalescing/stride 04-banks/banks 05-reduction/reduce \
         06-matmul/matmul 07-tensor/tensor 08-fusion/fusion 10-async/streams 11-attention/attention 13-races/races; do
  name=$(echo "$b" | tr / _)
  [ -x "./$b" ] || { echo "missing ./$b: run make first" >&2; exit 1; }
  echo "== $b"
  rc=0
  ./"$b" > "$out/$name.tsv" 2> "$out/$name.err" || rc=$?
  echo "exit $rc" >> "$out/$name.err"
  [ "$rc" -eq 0 ] || { echo "$b exited with $rc" >&2; failed=1; }
done
cp 12-backend/axpy_relu.ptx "$out/12-backend_axpy_relu.ptx"
cuobjdump -sass 12-backend/axpy_relu.cubin > "$out/12-backend_axpy_relu.sass"
# The race detector on the shared-memory reverse without its barrier. It reports the race,
# so its exit status is not an error here.
compute-sanitizer --tool racecheck --print-limit 4 ./13-races/races > "$out/13-races_racecheck.txt" 2>&1 || true
# No Nsight Compute profiles: the recording host runs inside an LXD container, where GPU
# performance counters are not accessible (ERR_NVGPUCTRPERM even for root with CAP_SYS_ADMIN).
cd "$out"
sha256sum *.tsv *.err *.ptx *.sass *.txt > SHA256SUMS
exit "$failed"
