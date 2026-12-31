# SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
# SPDX-License-Identifier: Apache-2.0
FROM --platform=$BUILDPLATFORM node:22-alpine@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400 AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM --platform=$BUILDPLATFORM node:22-alpine@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400 AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
ENV DOCKER_BUILD=1
RUN npm run build && mkdir /empty

FROM node:22-alpine@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400 AS runner
# The app starts with node alone, and the package managers of the base image bring their own vulnerabilities.
RUN apk upgrade --no-cache && rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn* /opt/yarn-*
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
ENV OSPO_IN_CONTAINER=1
ENV OSPO_DB_PATH=/data/ospo.sqlite
ENV OSPO_ARCHIVE_DIR=/data/archives
ENV OSPO_ORG_DIR=/org
ARG OSPO_VERSION=dev
ENV OSPO_VERSION=$OSPO_VERSION
LABEL org.opencontainers.image.title="OSPO in a Bottle" \
  org.opencontainers.image.source="https://github.com/KazuyoshiAkiyama/ospo-in-a-bottle" \
  org.opencontainers.image.licenses="Apache-2.0" \
  org.opencontainers.image.version=$OSPO_VERSION
COPY --from=builder --chown=node:node /empty /data
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/public ./public
COPY --from=builder --chown=node:node /app/config ./config
COPY --from=builder --chown=node:node /app/content ./content
COPY --from=builder --chown=node:node /app/db ./db
COPY --from=builder --chown=node:node /app/samples ./samples
COPY --from=builder --chown=node:node /app/dist ./dist
COPY --from=builder --chown=node:node /app/deploy ./deploy
USER node
EXPOSE 3000
ENTRYPOINT ["node", "dist/ospo.mjs"]
CMD ["start"]
