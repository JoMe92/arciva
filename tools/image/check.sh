#!/usr/bin/env bash
# Tries a finished image before others get it: reads photos in it, starts it with the files
# for a server on the internet, and imports a photo. Needs Docker and leaves nothing behind.
#
#   tools/image/check.sh arciva:ci-check
set -euo pipefail

image=$1
root=$(cd "$(dirname "$0")/../.." && pwd)
work=$(mktemp -d)
project="arciva-check-$$"

server() {
    docker compose -p "$project" -f "$work/deploy/docker-compose.arciva.yml" \
        -f "$work/deploy/docker-compose.public.yml" -f "$work/ports.yml" \
        --env-file "$work/deploy/.env.arciva" "$@"
}

clean_up() {
    result=$?
    if [[ -f "$work/ports.yml" ]]; then
        [[ $result == 0 ]] || server logs --tail 40 app worker caddy >&2 || true
        server down -v --remove-orphans > /dev/null 2>&1 || true
    fi
    rm -rf "$work"
}
trap clean_up EXIT

expect() {
    if [[ "$2" != "$3" ]]; then
        echo "$1: expected $2, got $3" >&2
        exit 1
    fi
    echo "$1: $3"
}

docker run --rm --read-only --tmpfs /tmp --cap-drop ALL \
    --security-opt no-new-privileges:true --user 1000:1000 \
    -v "$root/tools/image/check_image.py:/check_image.py:ro" \
    -v "$root/backend/tests:/tests:ro" \
    --entrypoint python "$image" /check_image.py

# In a copy, because the settings of a real server may be in the folder.
mkdir "$work/deploy"
cp "$root"/deploy/{docker-compose.arciva.yml,docker-compose.public.yml,Caddyfile.public} \
    "$work/deploy/"
password=$(openssl rand -hex 24)
cat > "$work/deploy/.env.arciva" << SETTINGS
ARCIVA_IMAGE=$image
ARCIVA_DOMAIN=localhost
SECRET_KEY=$(openssl rand -hex 32)
SETUP_CODE=$(openssl rand -hex 16)
POSTGRES_PASSWORD=$password
DATABASE_URL=postgresql+asyncpg://arciva:$password@postgres:5432/arciva
APP_PORT=0
SETTINGS
# Any free ports, so that it also works beside a server.
cat > "$work/ports.yml" << 'PORTS'
services:
  caddy:
    ports: !override [ "127.0.0.1::80", "127.0.0.1::443" ]
PORTS
server --progress quiet up -d --no-build --quiet-pull

http="http://localhost:$(server port caddy 80 | cut -d: -f2)"
https="https://localhost:$(server port caddy 443 | cut -d: -f2)"
app="http://localhost:$(server port app 8000 | cut -d: -f2)"
# The certificate comes from Caddy itself, as nobody else gives one to localhost.
ask() { curl -sk -o /dev/null --max-time 10 -w "$1" "${@:2}" || true; }
for _ in $(seq 60); do
    [[ "$(ask '%{http_code}' "$https/health")" == 200 ]] && break
    sleep 2
done

expect "Server" 200 "$(ask '%{http_code}' "$https/health")"
expect "Page" 200 "$(ask '%{http_code}' "$https/")"
expect "Without HTTPS" 308 "$(ask '%{http_code}' "$http/")"
expect "Photos without a login" 401 "$(ask '%{http_code}' "$https/v1/projects")"
expect "Another name" 421 "$(ask '%{http_code}' "$app/" -H 'Host: example.com')"
expect "Worker" running "$(server ps --format '{{.State}}' worker)"
expect "User of the server" 1000 "$(server exec -T app stat -c %u /proc/1 | tr -d '\r')"
server exec -T --user 1000:1000 app python - < "$root/tools/image/import_photo.py"
