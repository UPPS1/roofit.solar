# roofit.solar web (Next.js, client + admin). Build context: repo root.
#   docker build -f deploy/docker/web.Dockerfile --build-arg API_URL=http://roofit-api -t roofit-web .
# API_URL is baked into the /api/* rewrite at build time, so it must be the backend address
# as seen from the web container (in Azure Container Apps: http://<api app name>).
FROM node:22-bookworm-slim AS build
ARG API_URL=http://localhost:4000
ARG NEXT_PUBLIC_BASEMAP_STYLE_URL=
ARG NEXT_PUBLIC_PRIVACY_URL=
ENV CI=true TURBO_TELEMETRY_DISABLED=1 NEXT_TELEMETRY_DISABLED=1 \
    API_URL=$API_URL NEXT_PUBLIC_API_MOCK=0 \
    NEXT_PUBLIC_BASEMAP_STYLE_URL=$NEXT_PUBLIC_BASEMAP_STYLE_URL \
    NEXT_PUBLIC_PRIVACY_URL=$NEXT_PUBLIC_PRIVACY_URL
RUN npm install -g pnpm@9.15.0
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile --filter "@roofit/web..." \
 && pnpm --filter "@roofit/web..." run build \
 && pnpm --filter "@roofit/web" --prod deploy /out \
 && cp -r apps/web/.next /out/.next

FROM node:22-bookworm-slim
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build --chown=node:node /out /app
USER node
EXPOSE 3000
CMD ["node_modules/.bin/next", "start", "--port", "3000", "--hostname", "0.0.0.0"]
