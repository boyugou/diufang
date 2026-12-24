#!/usr/bin/env bash
# Trains every rule set by self-play and packs the networks into the app.
#
#   scripts/train-all.sh            188 minutes of self-play in total, on every core
#   scripts/train-all.sh 4          four times as long (leave it running overnight)
#
# Training continues from the network in models/, or after a fresh clone from the one in
# src/nets/. A new network is only kept if it beats the old one, so more time never makes
# the AI weaker. After a rule change that alters the shape of a network, delete its files.
# Each rule set is packed as soon as it is done, so the run can be stopped at any point.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p models
scale=${1:-1}
export THREADS=${THREADS:-$(getconf _NPROCESSORS_ONLN)}
cargo build --release --manifest-path engine/Cargo.toml
for job in "qifang 32" "wufang 7" "ningxia 18" "xinjiang 18" "qiafang 16" "weifang 12" "yanan 12" "liuzhou 12" "wuhu 8" "dabian 8" "shiwufang 45"; do
  set -- $job
  minutes=$(awk "BEGIN{print $2*$scale}")
  if [ ! -f "models/$1.bin" ] && [ -f "src/nets/$1.bin.gz" ]; then
    gunzip -c "src/nets/$1.bin.gz" > "models/$1.bin"
  fi
  start=()
  [ -f "models/$1.bin" ] && start=("models/$1.bin")
  echo "== $1, $minutes minutes, $THREADS threads"
  engine/target/release/train "$1" "$minutes" "models/$1.bin" ${start[@]+"${start[@]}"} | tee "models/$1.log"
  node scripts/pack-nets.mjs
done
