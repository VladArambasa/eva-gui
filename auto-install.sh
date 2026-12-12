#!/bin/sh
set -eu
cd -- "$(dirname -- "$0")"
if [ -f "${XDG_DATA_HOME:-$HOME/.local/share}/corvo/restore.json" ]; then
    exec python3 manage.py upgrade
fi
exec python3 manage.py install
