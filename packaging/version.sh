#!/bin/sh
# 版本號唯一來源：extension/manifest.json
sed -n 's/.*"version": "\([0-9.]*\)".*/\1/p' "$(dirname "$0")/../extension/manifest.json"
