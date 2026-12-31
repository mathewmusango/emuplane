# Base images are pinned by tag and index digest, so a scanner can read the patch; Dependabot moves both.
FROM docker.io/library/node:26.15.1-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS console

WORKDIR /src

# Manifests first, so a source-only change reuses this layer.
COPY web/package.json web/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm,sharing=locked \
    npm ci --no-audit --no-fund --prefer-offline

# Vite's transform cache is a build mount; the output is an ordinary layer.
COPY web/ ./
RUN --mount=type=cache,target=/src/node_modules/.vite,sharing=locked \
    npm run build

# Everything every role shares: the interpreter, the one dependency, the user, the version and
# the layer `app.py` and `core/` need to start.
FROM docker.io/library/python:3.15-alpine@sha256:13776e2caf0d34b5e76aedb7cec8682d4912b694e2cfda15ec7391124c1d211b AS base

LABEL org.opencontainers.image.title="emuplane" \
      org.opencontainers.image.description="Emuplane console, control API and AWS gateway" \
      org.opencontainers.image.source="https://github.com/mathewmusango/emuplane" \
      org.opencontainers.image.licenses="MIT"

# No .pyc files in the image, and logs stream out unbuffered.
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1


# The runtime id is fixed, so a mount, a policy or a log line can name it.
RUN addgroup -S -g 10001 emuplane \
    && adduser -S -D -H -u 10001 -G emuplane emuplane

WORKDIR /app

# One pin, installed before the sources so editing `control/` reuses this layer.
COPY requirements.txt /app/requirements.txt
RUN --mount=type=cache,target=/root/.cache/pip,sharing=locked \
    pip install --no-compile --require-hashes -r requirements.txt

# The version About reports, taken from the release the source is at: nothing in a deployment
# types it. The release build passes no argument, so the newest CHANGELOG entry is baked in;
# `--build-arg EP_VERSION=dev` says "a source build". `state.py` reads VERSION beside itself,
# and this image copies `control/core` to `/app/core`, so the file must land there.
ARG EP_VERSION=""
COPY CHANGELOG.md /tmp/CHANGELOG.md
RUN version="${EP_VERSION:-$(sed -n '/^## \[v\?[0-9][0-9.]*\]/ { s/^## \[v\?\([0-9][0-9.]*\)\].*/\1/; p; q; }' /tmp/CHANGELOG.md)}" \
    && mkdir -p /app/core \
    && printf '%s\n' "${version:-dev}" > /app/VERSION \
    && cp /app/VERSION /app/core/VERSION \
    && chown 10001:10001 /app/VERSION /app/core/VERSION \
    && rm /tmp/CHANGELOG.md

# The digest pins where the image starts, not what it ships: Alpine publishes a security fix into
# its repository before the official image is rebuilt, so a pinned base can lag by days. Taking the
# upgrade after the version layer makes it re-run on every release, while an unchanged tree keeps
# the layer; the scan runs on every build, so a base that moves ahead shows up as a green gate.
RUN apk upgrade --no-cache

# pip is dead weight at runtime: the one pinned dependency is installed above and stays.
# The paths glob, because a base-image bump moves the interpreter's directory with it.
RUN rm -rf /usr/local/lib/python3.*/site-packages/pip \
    /usr/local/lib/python3.*/site-packages/pip-*.dist-info \
    /usr/local/lib/python3.*/site-packages/README.txt

# The shared layer: the entrypoint, the role switch, the store, signing and the token tools.
COPY --chown=10001:10001 control/app.py control/roles.py control/signed.py \
     control/store.py control/dynamo.py control/backends.py control/traffic.py \
     control/api_token.py control/token_digest.py control/password.py /app/
# The shared modules the flat shims re-export: signing, the store and the compatibility chain.
COPY --chown=10001:10001 control/core /app/core

USER 10001:10001

# The first-setup job: the store's client and the template, and no server at all.
FROM base AS bootstrap
COPY --chown=10001:10001 bootstrap /app/bootstrap
CMD ["python", "/app/bootstrap/apply.py"]

# The emulator's front door on :4571; it never loads the console.
FROM base AS gateway
COPY --chown=10001:10001 control/gateway.py /app/gateway.py
EXPOSE 4571
CMD ["python", "/app/app.py", "--role", "gateway"]

# The console and the control API on :4570, with the built React app.
FROM base AS web
USER root
# CloudShell runs the AWS CLI and everyday shell tools inside the console pod; the base image is Python only.
RUN apk add --no-cache aws-cli=2.40.2-r0 curl=8.24.0-r0 bash=5.3.9-r2 jq=1.8.2-r0 \
    && rm -rf /var/cache/apk/*
USER 10001:10001
COPY --chown=10001:10001 --from=console /src/dist /app/static
COPY --chown=10001:10001 control/web.py control/console.py control/buckets.py \
     control/s3extra.py control/accesspoints.py control/ecr_sizes.py \
     control/mail.py control/totp.py control/shell.py /app/
EXPOSE 4570
CMD ["python", "/app/app.py", "--role", "web"]

# The default: both servers in one container, plus the first-setup job where it has always been.
FROM web AS all
COPY --chown=10001:10001 control/gateway.py /app/gateway.py
COPY --chown=10001:10001 bootstrap /app/bootstrap
EXPOSE 4570 4571
CMD ["python", "/app/app.py"]
