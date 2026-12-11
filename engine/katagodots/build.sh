#!/bin/sh
# Build katagodots.js + katagodots.wasm: KataGoDots' net evaluation (CPU "Eigen" backend,
# one thread) plus the small search of kd_harness.cpp, for the web app.
# Needs: git, python3-free; emsdk (emcc on PATH, `source emsdk_env.sh`), curl, tar.
# Fetches KataGoDots (pinned), Eigen 3.4.0 and zlib 1.3.1 into a temporary folder.
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
WORK="${KD_WORK:-/tmp/kd-build}"
KD_COMMIT=d01faacba6620753e28c04d3977f18fc2f462317
mkdir -p "$WORK" && cd "$WORK"
[ -d KataGoDots ] || git clone -q https://github.com/KvanTTT/KataGoDots
(cd KataGoDots && git checkout -q -f $KD_COMMIT && git apply "$HERE/kd-sync.patch")
[ -d eigen-3.4.0 ] || { curl -sL https://gitlab.com/libeigen/eigen/-/archive/3.4.0/eigen-3.4.0.tar.gz | tar xz; }
[ -d zlib ] || git clone -q --depth 1 --branch v1.3.1 https://github.com/madler/zlib
mkdir -p obj
for f in adler32 compress crc32 deflate gzclose gzlib gzread gzwrite infback inffast inflate inftrees trees uncompr zutil; do
  emcc -O3 -msimd128 -DHAVE_UNISTD_H -c zlib/$f.c -o obj/zlib_$f.o
done
cd KataGoDots/cpp
mkdir -p kd && cp "$HERE/kd_harness.cpp" kd/
SRC="$(ls core/*.cpp | grep -v 'threadtest\|win_rocm\|commandloop') $(ls game/*.cpp) neuralnet/desc.cpp neuralnet/modelversion.cpp neuralnet/nninputs.cpp neuralnet/nninputsdots.cpp neuralnet/eigenbackend.cpp neuralnet/nneval.cpp neuralnet/sgfmetadata.cpp dataio/files.cpp search/mutexpool.cpp version.cpp kd/kd_harness.cpp"
for f in $SRC; do
  o="$WORK/obj/$(echo $f | tr / _).o"
  em++ -O3 -msimd128 -fwasm-exceptions -std=c++17 -DKD_SYNC -DUSE_EIGEN_BACKEND -DNO_GIT_REVISION -DNDEBUG \
    -I"$WORK/eigen-3.4.0" -I"$WORK/zlib" -Iexternal/filesystem-1.5.8/include -Iexternal -c $f -o $o &
  while [ "$(jobs -r | wc -l)" -ge 4 ]; do sleep 0.2; done
done
wait
em++ -O3 -msimd128 -fwasm-exceptions "$WORK"/obj/*.o -o "$HERE/katagodots.js" \
  -sMODULARIZE -sEXPORT_ES6 -sENVIRONMENT=web,worker,node -sALLOW_MEMORY_GROWTH -sINITIAL_MEMORY=268435456 \
  -sMAXIMUM_MEMORY=1073741824 -sFORCE_FILESYSTEM -sEXPORTED_RUNTIME_METHODS=FS,ccall,cwrap,UTF8ToString \
  -sEXPORTED_FUNCTIONS=_malloc,_free,_kd_open,_kd_new,_kd_stone,_kd_begin,_kd_play,_kd_next,_kd_captures,_kd_search,_kd_playouts,_kd_root_win,_kd_root_count,_kd_root_get,_kd_error \
  -sSTACK_SIZE=2097152
ls -l "$HERE"/katagodots.js "$HERE"/katagodots.wasm
