#!/usr/bin/env bash
# Writes the SBOM of a folder or an image as CycloneDX and SPDX.
#
#   tools/sbom/create.sh <source for Syft> <name> [output folder]
#   tools/sbom/create.sh dir:. source
#   tools/sbom/create.sh registry:ghcr.io/jome92/arciva:latest image
set -euo pipefail

source=$1
name=$2
out=${3:-sbom}
mkdir -p "$out"

exclude=()
if [[ "$source" == dir:* ]]; then
    # On a development machine, these folders hold what the lockfiles already list.
    exclude=(--exclude './**/node_modules/**' --exclude './**/.venv/**'
        --exclude './**/.pixi/**' --exclude './**/target/**')
fi

"${SYFT:-syft}" scan "$source" --source-name "arciva-$name" "${exclude[@]}" \
    -o "cyclonedx-json=$out/$name.cdx.json" -o "spdx-json=$out/$name.spdx.json"

# An SBOM that lost a part would find nothing there and look clean.
if [[ "$name" == source ]]; then
    expected=(npm/ cargo/ pypi/ maven/androidx. github/)
else
    expected=(apk/ pypi/)
fi
for type in "${expected[@]}"; do
    count=$(jq --arg start "pkg:$type" \
        '[.components[] | select((.purl // "") | startswith($start))] | length' \
        "$out/$name.cdx.json")
    echo "$type: $count"
    if [[ "$count" -eq 0 ]]; then
        echo "The SBOM contains no packages with pkg:$type." >&2
        exit 1
    fi
done
