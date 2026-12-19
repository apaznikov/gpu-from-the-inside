#!/bin/sh
# build.sh NAME SOURCE OUTPUT
# Compile SOURCE (a student's version of NAME/NAME.cu) as its own translation unit, check
# which symbols it uses, compile the harness NAME/test.cu, and link the two into OUTPUT.
# Exit status: 0 built; 3 rejected (a library, or a symbol the student file must not define
# or call); 4 the student file does not compile; 5 the harness does not compile or link.
# ARCH (default native: the GPU of this machine) and NVCC come from the environment.
set -u
name=$1 src=$2 out=$3
here=$(cd "$(dirname "$0")" && pwd)
NVCC=${NVCC:-nvcc}
ARCH=${ARCH:-native}
FLAGS="-O3 -std=c++17 -arch=$ARCH -lineinfo"
obj=$out.student.o
hobj=$out.harness.o
rm -f "$out" "$obj" "$hobj"
[ -d "$here/$name" ] || { echo "build: no assignment $name"; exit 5; }
[ -f "$src" ] || { echo "build: no file $src"; exit 4; }
echo "build: $name from $src"
$NVCC $FLAGS -I"$here/$name" -c "$src" -o "$obj" || { echo "build: the student file does not compile"; exit 4; }
# Any symbol of a library, called or instantiated (CUB and Thrust are header-only, so their
# templates appear in the object itself).
libs=$(nm -C "$obj" | grep -E -o 'cublas[A-Za-z0-9_]*|cusparse[A-Za-z0-9_]*|cufft[A-Za-z0-9_]*|curand[A-Za-z0-9_]*|cusolver[A-Za-z0-9_]*|nccl[A-Za-z0-9_]*|cub::|thrust::|cutlass::' | sort -u | head -n 5 | tr '\n' ' ')
if [ -n "$libs" ]; then
  echo "build: REJECTED: the student file uses a library ($libs); write the kernels yourself"
  exit 3
fi
# Symbols it must not define: they would replace the CUDA runtime, the C library or the
# harness when linked.
defs=$(nm -g --defined-only "$obj" | awk '{print $3}' |
  grep -E '^(cuda|cu[A-Z]|__cuda|main$|exit$|_exit$|atexit$|printf$|puts$|fputs$|fwrite$|write$|launch_work)' | head -n 5 | tr '\n' ' ')
if [ -n "$defs" ]; then
  echo "build: REJECTED: the student file defines $defs, which belongs to the CUDA runtime, the C library or the harness"
  exit 3
fi
# Calls it must not make: ending the process without exit handlers, or loading other code.
# (exit itself cannot be listed: nvcc's host copy of every __device__ function calls it.
# An exit() from student code runs the harness's exit handler, which prints FAIL.)
calls=$(nm -u "$obj" | awk '{print $2}' |
  grep -E '^(_exit|_Exit|quick_exit|dlopen|dlsym|system|fork|vfork|execl|execv|execve|execvp|posix_spawn|kill|raise)$' | tr '\n' ' ')
if [ -n "$calls" ]; then
  echo "build: REJECTED: the student file calls $calls"
  exit 3
fi
libs_harness=""
[ "$name" = sgemm ] && libs_harness=-lcublas
$NVCC $FLAGS -I"$here/$name" -c "$here/$name/test.cu" -o "$hobj" || { echo "build: the harness does not compile"; exit 5; }
$NVCC $FLAGS -o "$out" "$hobj" "$obj" $libs_harness || { echo "build: linking failed"; exit 5; }
rm -f "$obj" "$hobj"
echo "build: ok, $out"
