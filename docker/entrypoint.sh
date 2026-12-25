#!/usr/bin/env bash
set -euo pipefail

PORT="${PORT:-8000}"
export APP_DB_PATH="${APP_DB_PATH:-/data/db/app.db}"
export APP_MEDIA_ROOT="${APP_MEDIA_ROOT:-/data/media}"
export LOGS_DIR="${LOGS_DIR:-/data/logs}"
# Nobody but this user, and its group, can read new files.
umask 027
# With "*", uvicorn believes the first address in X-Forwarded-For, which visitors can write
# themselves if the proxy only adds theirs. With these networks, in which proxies are, the
# last address that is not a proxy counts.
if [[ "${FORWARDED_ALLOW_IPS:-}" == "*" ]]; then
  export FORWARDED_ALLOW_IPS="127.0.0.0/8,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,::1,fc00::/7"
fi

folders=("$(dirname "$APP_DB_PATH")" "$APP_MEDIA_ROOT" "$LOGS_DIR")
if [[ "${1:-}" == helper ]]; then
  folders+=(/data/helper)
elif [[ "${1:-}" == storage ]]; then
  # The folder with the originals is not touched. Its owner decides who may write there.
  folders=(/data/storage)
fi

as_user=()
if [[ "$(id -u)" == 0 ]]; then
  user="${PUID:-1000}" group="${PGID:-1000}"
  mkdir -p "${folders[@]}"
  if [[ "$user" != 0 ]]; then
    for folder in "${folders[@]}"; do
      # Up to version 0.49, everything belonged to root. This takes a while only once.
      if [[ "$(stat -c %u "$folder")" != "$user" ]]; then
        echo "Changing the owner of $folder to $user:$group"
        chown -R "$user:$group" "$folder" ||
          echo "The owner of $folder cannot be changed. User $user needs access to it." >&2
      fi
    done
    as_user=(setpriv --reuid "$user" --regid "$group" --clear-groups --no-new-privs
      --inh-caps=-all --bounding-set=-all)
  fi
else
  mkdir -p "${folders[@]}"
fi

case "${1:-api}" in
  api)
    exec "${as_user[@]}" uvicorn backend.app.main:app --host 0.0.0.0 --port "$PORT"
    ;;
  worker)
    exec "${as_user[@]}" arq backend.worker.worker.WorkerSettings
    ;;
  helper)
    exec "${as_user[@]}" python -m backend.desktop helper --data-dir /data "${@:2}"
    ;;
  storage)
    exec "${as_user[@]}" python -m backend.desktop storage --data-dir /data "${@:2}"
    ;;
  *)
    exec "${as_user[@]}" "$@"
    ;;
esac
