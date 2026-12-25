# Suscito: one image for every environment. Addresses and secrets come at start, never in here.
FROM node:22-slim AS build
WORKDIR /app
# CI=true: pnpm and corepack never wait for an answer.
ENV CI=true COREPACK_ENABLE_DOWNLOAD_PROMPT=0 NODE_OPTIONS=--dns-result-order=ipv4first
RUN corepack enable
COPY . .
RUN for try in 1 2 3; do timeout 120 corepack install && break; sleep 10; done && pnpm --version
RUN pnpm install --frozen-lockfile --filter @suscito/web...
RUN pnpm --filter @suscito/web build
# What the server needs to run, and nothing else.
RUN rm -rf node_modules apps/*/node_modules packages/*/node_modules \
 && pnpm install --frozen-lockfile --prod --filter @suscito/server...

FROM node:22-slim
WORKDIR /app
ARG SOURCE_COMMIT=dev
ENV NODE_ENV=production APP_VERSION=$SOURCE_COMMIT PORT=3000
# curl: the host checks the health with it before it switches to a new release.
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./
COPY --from=build /app/packages ./packages
COPY --from=build /app/apps/server ./apps/server
COPY --from=build /app/apps/web/dist ./apps/web/dist
USER node
EXPOSE 3000
# /health never touches the database.
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD curl -fsS http://127.0.0.1:3000/health || exit 1
CMD ["node", "apps/server/src/main.ts"]
