# HTTPS on your development machine

Phones install a web app and offer it for sharing only over HTTPS. This page serves your local build that way, to test on real devices. For a server in use, see [HTTPS](../configuration.md#https).

The API itself serves the built web app here, so that both use one HTTPS address. The Vite server can use HTTPS too, but the app then calls the API on port 8000 over HTTPS as well, so that alone is not enough.

## 1. Create a certificate

Install [mkcert](https://github.com/FiloSottile/mkcert#installation), then run in the repository folder, with the address of your machine:

```bash
mkcert -install
mkdir -p frontend/.certs
mkcert -key-file frontend/.certs/arciva-key.pem -cert-file frontend/.certs/arciva-cert.pem localhost 192.168.178.20
```

Git ignores the folder. Never share the key.

## 2. Build and start

Redis must be running, and the worker too if you want to import photos. Stop any other API on port 8000.

```bash
pnpm --filter ./frontend build
FRONTEND_DIST_DIR=frontend/dist uvicorn backend.app.main:app --host 0.0.0.0 --port 8000 \
  --ssl-keyfile frontend/.certs/arciva-key.pem --ssl-certfile frontend/.certs/arciva-cert.pem
```

Open `https://192.168.178.20:8000`. Build again after each change.

## 3. Trust the certificate on the phone

`mkcert -CAROOT` shows the folder with `rootCA.pem`. Copy **only this file** to the phone, never `rootCA-key.pem`.

- **Android:** Settings, search for "CA certificate", and install the file.
- **iPhone:** open the file, install the profile, then switch it on under Settings → General → About → Certificate Trust Settings.

Remove it from the phone when you are done. Then work through the [PWA test checklist](../pwa-qa-checklist.md).

## Vite with HTTPS

If the API is reachable over HTTPS elsewhere, the Vite server can use the certificate. Paths are relative to `frontend/`:

```text
DEV_SERVER_HTTPS=true
DEV_SERVER_HTTPS_KEY=.certs/arciva-key.pem
DEV_SERVER_HTTPS_CERT=.certs/arciva-cert.pem
VITE_API_BASE_URL=https://your-api:8000
```
