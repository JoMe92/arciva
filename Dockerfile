# syntax=docker/dockerfile:1.7

# The frontend output is the same for every platform, so it is built once. The workflows
# build it in a job of its own and pass it instead of this stage, so that no package of
# the frontend runs where the image is published.
FROM --platform=$BUILDPLATFORM node:26-bookworm-slim@sha256:91800df00693b328158b9ed5ed77eb28d63afdba500fed37789eed57dc17e214 AS frontend-builder
WORKDIR /workspace
RUN npm install -g pnpm@12.10.1
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
COPY frontend/package.json frontend/
# The token is only there while this line runs, and in no layer of the image.
RUN --mount=type=secret,id=github_token,required=true \
    pnpm config set @JoMe92:registry https://npm.pkg.github.com \
    && pnpm config set //npm.pkg.github.com/:_authToken "$(cat /run/secrets/github_token)" \
    && { pnpm install --frozen-lockfile --filter ./frontend; result=$?; \
         pnpm config delete //npm.pkg.github.com/:_authToken; exit $result; }
COPY frontend ./frontend
RUN pnpm --filter ./frontend build

# Cross-compiles the native image module instead of emulating the target platform.
FROM --platform=$BUILDPLATFORM rust:1-slim-bookworm@sha256:47145dcd375f5f2a29b245a79009b5a341c6001cf42e9bff5f5e5ab9f4abf16a AS native-builder
ARG TARGETARCH
COPY native/build-requirements.txt /tmp/
RUN apt-get update \
    && apt-get install -y --no-install-recommends git python3 python3-venv \
    && rm -rf /var/lib/apt/lists/* \
    && python3 -m venv /opt/maturin \
    && /opt/maturin/bin/pip install --no-cache-dir --only-binary :all: \
        --require-hashes -r /tmp/build-requirements.txt
WORKDIR /native
COPY native ./
RUN case "$TARGETARCH" in \
        amd64) target=x86_64-unknown-linux-gnu ;; \
        arm64) target=aarch64-unknown-linux-gnu ;; \
        *) echo "Unsupported architecture: $TARGETARCH" >&2; exit 1 ;; \
    esac \
    && rustup target add "$target" \
    && PATH="/opt/maturin/bin:$PATH" maturin build --release --locked --zig \
        --target "$target" --compatibility manylinux_2_28 --out /wheels

FROM python:3.11-slim@sha256:460ebf263e489b10d56154d7e3f4380623a3dbbb28c1c71d49a0a9766864801d AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

# Without compilers: all packages come as wheels, with the libraries they need.
RUN apt-get update \
    && apt-get upgrade -y \
    && apt-get install -y --no-install-recommends perl \
    && rm -rf /var/lib/apt/lists/*

# Not from Debian: its version runs code from prepared photos (CVE-2026-151084). The same
# file as in packaging/fetch_tools.py.
ADD --checksum=sha256:ccbdf91d0d1ce9e2178f543eade27fc68353b9ee9f69f153d97506a4705484b9 \
    https://sourceforge.net/projects/exiftool/files/Image-ExifTool-13.70.tar.gz/download \
    /tmp/exiftool.tar.gz
RUN mkdir /opt/exiftool \
    && tar xzf /tmp/exiftool.tar.gz -C /opt/exiftool --strip-components=1 --no-same-owner \
        --wildcards '*/exiftool' '*/lib' \
    && rm /tmp/exiftool.tar.gz
ENV PATH=/opt/exiftool:$PATH
RUN test "$(exiftool -ver)" = 13.70

WORKDIR /app

COPY backend/requirements.txt ./backend/requirements.txt
RUN pip install --no-cache-dir --only-binary :all: --require-hashes \
    -r backend/requirements.txt

COPY --from=native-builder /wheels /tmp/wheels
# Nothing is installed after this, so the tools for it are not needed either.
RUN pip install --no-cache-dir --no-index --no-deps /tmp/wheels/*.whl \
    && rm -r /tmp/wheels \
    && pip uninstall --yes --root-user-action ignore setuptools wheel pip

# Finds photos that lie on their side. MIT license, see backend/app/services/upright.py.
ADD --chmod=644 --checksum=sha256:cffe911c1dff47fbfbbd90110aaab9c07134645c460d35b3ae8832079bea91ba \
    https://huggingface.co/DuarteBarbosa/deep-image-orientation-detection/resolve/9bc7687b9fd5152e220084ca23e13e7fa1daec38/orientation_model_v2_0.9882.onnx \
    ./models/orientation.onnx

COPY backend ./backend
COPY --from=frontend-builder /workspace/frontend/dist /app/frontend_dist
COPY docker/entrypoint.sh /usr/local/bin/arciva-entrypoint.sh
RUN chmod +x /usr/local/bin/arciva-entrypoint.sh \
    && mkdir -p /data/db /data/media /data/logs

ENV FRONTEND_DIST_DIR=/app/frontend_dist \
    APP_DB_PATH=/data/db/app.db \
    APP_MEDIA_ROOT=/data/media \
    LOGS_DIR=/data/logs \
    HOME=/tmp \
    PORT=8000

EXPOSE 8000

ENTRYPOINT ["/usr/local/bin/arciva-entrypoint.sh"]
CMD ["api"]
