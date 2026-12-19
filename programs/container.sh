#!/bin/bash
# Run a command in the CUDA 12.6.3 devel container on a host whose Docker has no NVIDIA
# runtime: the GPUs are passed as device nodes and the host driver's user-space libraries
# are mounted read-only at the paths CUDA looks for. Run from the repository root:
#
#   GPUS="" programs/container.sh make -C programs extra        (no GPU, no network: build only)
#   GPUS="0" programs/container.sh sh -c 'cd programs && ./run-extra.sh single'
#
# GPUS lists nvidia-smi indices; the container sees them renumbered from 0 in the same
# (PCI bus) order. The repository is mounted at /w; EXTRA_MOUNTS adds "-v host:container"
# options. The container's host name is "gpu", so no record names the machine.
set -eu
IMAGE=nvidia/cuda@sha256:d49bb8a4ff97fb5fe477947a3f02aa8c0a53eae77e11f00ec28618a0bcaa2ad1  # 12.6.3-devel-ubuntu22.04
DRV=${DRIVER_VERSION:-595.71.05}
LIB=/usr/lib/x86_64-linux-gnu
opts=(--rm --cpus=8 --hostname gpu --shm-size=2g -u "$(id -u):$(id -g)" -v "$PWD:/w" -w /w)
# shellcheck disable=SC2206
opts+=(${EXTRA_MOUNTS:-})
if [ -n "${GPUS:-}" ]; then
  # Each GPU's own node, plus the control and unified-memory nodes every CUDA program opens.
  ngpus=0
  for g in $GPUS; do opts+=(--device "/dev/nvidia$g"); ngpus=$((ngpus + 1)); done
  opts+=(-e "NGPUS=$ngpus")  # how many GPUs the container has, for run-extra.sh multi
  opts+=(--device /dev/nvidiactl --device /dev/nvidia-uvm --device /dev/nvidia-uvm-tools)
  # The driver's libraries, each under the .so.1 name programs open: CUDA itself, the PTX
  # JIT, NVML (nvidia-smi and NCCL use it), and the debugger back end (compute-sanitizer).
  for l in libcuda libnvidia-ptxjitcompiler libnvidia-ml libcudadebugger; do
    [ -s "$LIB/$l.so.$DRV" ] || { echo "missing $LIB/$l.so.$DRV" >&2; exit 1; }
    opts+=(-v "$LIB/$l.so.$DRV:$LIB/$l.so.1:ro")
  done
  # nvidia-smi of the same driver version, for the run records.
  opts+=(-v "$(command -v nvidia-smi):/usr/local/bin/nvidia-smi:ro")
else
  opts+=(--network none)
fi
exec docker run "${opts[@]}" "$IMAGE" "$@"
