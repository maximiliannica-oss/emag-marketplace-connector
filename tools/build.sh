#!/bin/sh
# Build pentru Cloudflare Pages: copiază doar fișierele aplicației în dist/
# (fără tools/, README, CLAUDE.md, .github). Comanda de build în Cloudflare: sh tools/build.sh
set -e
rm -rf dist
mkdir dist
cp -r index.html sw.js manifest.webmanifest icon.svg icons css js data dist/
echo "dist/: $(find dist -type f | wc -l) fișiere"
