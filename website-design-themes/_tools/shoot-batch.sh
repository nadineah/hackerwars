#!/bin/sh
# node shoot for every theme id given, to $OUT/<id>.png and, with DARK=1, also the other mode to <id>-other.png
for t in "$@"; do
  node shoot.mjs "$t" --out "$OUT/$t.png" 2>&1 | tail -1 | sed "s/^/$t: /"
  if [ -n "$OTHER" ]; then node shoot.mjs "$t" $OTHER --out "$OUT/$t-other.png" 2>&1 | tail -1 | sed "s/^/$t other: /"; fi
done
