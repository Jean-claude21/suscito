# Suscito: one image for every environment. Addresses and secrets come at start, never in here.
FROM node:22-trixie-slim AS build
WORKDIR /app
# CI=true: pnpm and corepack never wait for an answer.
ENV CI=true COREPACK_ENABLE_DOWNLOAD_PROMPT=0 NODE_OPTIONS=--dns-result-order=ipv4first
RUN corepack enable
COPY . .
RUN for try in 1 2 3; do timeout 120 corepack install && break; sleep 10; done && pnpm --version
RUN pnpm install --frozen-lockfile --filter @suscito/web... --filter @suscito/machine...
ARG SOURCE_COMMIT=dev
RUN pnpm --filter @suscito/web build && SOURCE_COMMIT=$SOURCE_COMMIT pnpm --filter @suscito/machine build
# What the server needs to run, and nothing else.
RUN rm -rf node_modules apps/*/node_modules packages/*/node_modules \
 && pnpm install --frozen-lockfile --prod --filter @suscito/server...

FROM node:22-trixie-slim
WORKDIR /app
# pg_dump, as recent as the database (17), and the authorities it trusts.
RUN apt-get update && apt-get install -y --no-install-recommends postgresql-client-17 ca-certificates \
 && rm -rf /var/lib/apt/lists/* && pg_dump --version
ARG SOURCE_COMMIT=dev
ENV NODE_ENV=production APP_VERSION=$SOURCE_COMMIT PORT=3000
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./
COPY --from=build /app/packages ./packages
COPY --from=build /app/apps/server ./apps/server
COPY --from=build /app/apps/web/dist ./apps/web/dist
COPY --from=build /app/apps/machine/dist/machine.tgz ./apps/machine/dist/machine.tgz
# The files people send: a volume is mounted here, and takes the owner of this folder.
RUN mkdir /data && chown node:node /data
ENV FILES_DIR=/data/files COPIES_DIR=/data/copies
USER node
EXPOSE 3000
# /health never touches the database. The host switches to a new release only once it answers.
HEALTHCHECK --interval=10s --timeout=5s --start-period=30s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "apps/server/src/main.ts"]
