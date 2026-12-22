#!/bin/sh
# Native build of kd_harness.cpp + kd_main.cpp (a text protocol front end) for engine
# matches: `node engine/match/runner.ts --pair draft:kd --kd engine/katagodots/kd-native
# --kd-model net.bin.gz ...`. Same sources and search as the app's WebAssembly build.
# Needs: git, curl, g++, zlib headers. Net: see README.md (not kept in the repository).
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
WORK="${KD_WORK:-/tmp/kd-build}"
KD_COMMIT=d01faacba6620753e28c04d3977f18fc2f462317
mkdir -p "$WORK" && cd "$WORK"
[ -d KataGoDots ] || git clone -q https://github.com/KvanTTT/KataGoDots
(cd KataGoDots && git checkout -q -f $KD_COMMIT && git apply "$HERE/kd-sync.patch")
[ -d eigen-3.4.0 ] || { curl -sL https://gitlab.com/libeigen/eigen/-/archive/3.4.0/eigen-3.4.0.tar.gz | tar xz; }
mkdir -p objn
cd KataGoDots/cpp
mkdir -p kd && cp "$HERE/kd_harness.cpp" "$HERE/kd_main.cpp" kd/
SRC="$(ls core/*.cpp | grep -v 'threadtest\|win_rocm\|commandloop') $(ls game/*.cpp) neuralnet/desc.cpp neuralnet/modelversion.cpp neuralnet/nninputs.cpp neuralnet/nninputsdots.cpp neuralnet/eigenbackend.cpp neuralnet/nneval.cpp neuralnet/sgfmetadata.cpp dataio/files.cpp search/mutexpool.cpp version.cpp kd/kd_harness.cpp kd/kd_main.cpp"
for f in $SRC; do
  o="$WORK/objn/$(echo $f | tr / _).o"
  g++ -O3 -march=native -std=c++17 -DKD_SYNC -DUSE_EIGEN_BACKEND -DNO_GIT_REVISION -DNDEBUG \
    -I"$WORK/eigen-3.4.0" -Iexternal/filesystem-1.5.8/include -Iexternal -c $f -o $o &
  while [ "$(jobs -r | wc -l)" -ge "${JOBS:-4}" ]; do sleep 0.2; done
done
wait
g++ -O3 "$WORK"/objn/*.o -o "$HERE/kd-native" -lz -lpthread
ls -l "$HERE/kd-native"
