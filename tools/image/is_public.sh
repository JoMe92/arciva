#!/usr/bin/env bash
# Says whether everybody can load an image of ghcr.io, asking like Fly.io: without a login.
# Loads only the description of the image, and needs no Docker.
#
#   tools/image/is_public.sh ghcr.io/jome92/arciva-gallery-host:0.54.0
set -euo pipefail

image=$1
if [[ ! "$image" =~ ^ghcr\.io/([a-z0-9._/-]+)[:@]([A-Za-z0-9._:-]+)$ ]]; then
    echo "Name an image of ghcr.io with its tag or digest" >&2
    exit 2
fi
name=${BASH_REMATCH[1]}
version=${BASH_REMATCH[2]}
index="application/vnd.oci.image.index.v1+json"
manifest="application/vnd.oci.image.manifest.v1+json"

ask() {
    curl --silent --show-error --max-time 30 --retry 3 --retry-delay 5 "$@"
}

token=$(ask "https://ghcr.io/token?service=ghcr.io&scope=repository:$name:pull" \
    | jq -r '.token // empty')
status=401
if [[ -n "$token" ]]; then
    status=$(ask --head --output /dev/null --write-out '%{http_code}' \
        --header "Authorization: Bearer $token" --header "Accept: $index, $manifest" \
        "https://ghcr.io/v2/$name/manifests/$version")
fi
if [[ "$status" != 200 ]]; then
    echo "$image cannot be loaded without a login (status $status)." >&2
    exit 1
fi
echo "$image can be loaded by everybody."
