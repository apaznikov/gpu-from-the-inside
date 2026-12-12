#!/bin/sh
# Record one run of every benchmark into runs/<date>/. Run inside the CUDA container,
# from the programs/ directory, with the GPU chosen by CUDA_VISIBLE_DEVICES.
set -u
out=../runs/${RUN_DATE:?set RUN_DATE}
mkdir -p "$out"
nvcc --version > "$out/nvcc.txt"
for b in 01-workers/saxpy 02-warp/divergence 03-coalescing/stride 04-banks/banks 05-reduction/reduce \
         06-matmul/matmul 07-tensor/tensor 08-fusion/fusion 10-async/streams 11-attention/attention 13-races/races; do
  name=$(echo "$b" | tr / _)
  echo "== $b"
  ./"$b" > "$out/$name.tsv" 2> "$out/$name.err"; echo "exit $?" >> "$out/$name.err"
done
cp 12-backend/axpy_relu.ptx "$out/12-backend_axpy_relu.ptx"
cuobjdump -sass 12-backend/axpy_relu.cubin > "$out/12-backend_axpy_relu.sass"
# The race detector on the shared-memory reverse without its barrier.
compute-sanitizer --tool racecheck --print-limit 4 ./13-races/races > "$out/13-races_racecheck.txt" 2>&1 || true
# No Nsight Compute profiles: the recording host runs inside an LXD container, where GPU
# performance counters are not accessible (ERR_NVGPUCTRPERM even for root with CAP_SYS_ADMIN).
cd "$out" && sha256sum *.tsv *.ptx *.sass *.txt 2>/dev/null > SHA256SUMS
