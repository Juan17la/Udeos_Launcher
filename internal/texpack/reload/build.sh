#!/bin/sh
# Rebuilds reload.jar from Reload.java (Java 8 bytecode, so every Minecraft version's Java runs it).
set -e
cd "$(dirname "$0")"
out=$(mktemp -d)
javac --release 8 -Xlint:-options -d "$out" Reload.java
printf 'Premain-Class: udeos.reload.Reload\n' > "$out/manifest"
(cd "$out" && jar --create --file reload.jar --manifest manifest --date=2026-01-01T00:00:00Z udeos)
mv "$out/reload.jar" .
rm -r "$out"
