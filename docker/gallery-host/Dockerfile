# syntax=docker/dockerfile:1.7
# The gallery host. It gets the pages already built, so that no token for the packages of
# the frontend has to leave the computer that builds them:
#   pnpm --filter ./frontend build:gallery

# The same system as in the image of the server.
FROM cgr.dev/chainguard/wolfi-base:latest@sha256:0832f44406b8c9adac5783a829e2cae1daa7a7f32f56e61135f13151995385fc AS base
RUN apk upgrade --no-cache && apk add --no-cache python-3.12

FROM base AS python-packages
RUN apk add --no-cache py3.12-pip && python3.12 -m venv /opt/python
COPY backend/share/requirements.txt /tmp/
RUN /opt/python/bin/pip install --no-cache-dir --only-binary :all: --require-hashes \
        -r /tmp/requirements.txt \
    && /opt/python/bin/pip uninstall --yes pip

FROM base
ENV PATH=/opt/python/bin:$PATH \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    LANG=C.UTF-8 \
    HOME=/tmp
WORKDIR /app
COPY --from=python-packages /opt/python /opt/python
COPY backend/__init__.py ./backend/
COPY backend/share ./backend/share
COPY frontend/dist-gallery ./pages
EXPOSE 8000
# Starts as root to take over a new volume, and gives up all rights before it listens.
CMD ["python", "-m", "backend.share"]
