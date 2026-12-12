#!/bin/sh
set -eu
cd -- "$(dirname -- "$0")"
for f in ./*.sh; do sh -n "$f"; done
python3 -c 'import ast; ast.parse(open("manage.py").read())'
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT HUP INT TERM
cp shell/extension.js "$tmp/extension.mjs"
cp shell/graphs.js "$tmp/graphs.mjs"
cp tests/graph-test.mjs "$tmp/graph-test.mjs"
node --check "$tmp/extension.mjs"
node --check "$tmp/graphs.mjs"
node "$tmp/graph-test.mjs"
PYTHONDONTWRITEBYTECODE=1 python3 tests/test-install.py
