# roofit.solar API (Fastify + inline pg-boss worker). Build context: repo root.
#   docker build -f deploy/docker/api.Dockerfile -t roofit-api .
# The image keeps dev dependencies on purpose: the entrypoint runs `prisma migrate deploy` and the
# seed (tsx) before the server starts, and the same image runs the LOD2 import job (INT-5.2).
FROM node:22-bookworm AS build
ENV CI=true TURBO_TELEMETRY_DISABLED=1
RUN npm install -g pnpm@9.15.0
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile --filter "@roofit/api..." \
 && pnpm --filter "@roofit/api..." run build

# Full (non-slim) image in both stages: Prisma downloads the schema engine for the libssl it finds at
# install time, and the engine needs libssl and the system CA store to reach
# Azure PostgreSQL over TLS.
FROM node:22-bookworm
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4000
WORKDIR /repo
COPY --from=build /repo /repo
COPY deploy/docker/api-entrypoint.sh /usr/local/bin/api-entrypoint.sh
COPY deploy/scripts/import-lod2-estonia.sh /usr/local/bin/import-lod2-estonia.sh
# TS helpers run with tsx from apps/api, so their imports resolve against the API's dependencies
COPY deploy/scripts/*.ts /repo/apps/api/.deploy/
RUN chmod +x /usr/local/bin/api-entrypoint.sh /usr/local/bin/import-lod2-estonia.sh \
 && mkdir -p /repo/apps/api/data/photos && chown -R node:node /repo/apps/api/data
USER node
WORKDIR /repo/apps/api
EXPOSE 4000
CMD ["/usr/local/bin/api-entrypoint.sh"]
