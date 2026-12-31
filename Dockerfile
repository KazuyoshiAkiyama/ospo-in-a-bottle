# SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
# SPDX-License-Identifier: Apache-2.0
FROM --platform=$BUILDPLATFORM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM --platform=$BUILDPLATFORM node:22-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
ENV DOCKER_BUILD=1
RUN npm run build && mkdir /empty

FROM node:22-alpine AS runner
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
