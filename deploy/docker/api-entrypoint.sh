#!/bin/sh
# Container start: migrate the database, seed, then run the API (INT-5.2).
#   SEED_MODE=none        nothing
#   SEED_MODE=production  products + admin (deploy/scripts/seed-production.ts)
#   SEED_MODE=demo        the same through `pnpm db:seed` (prisma/seed.ts)
set -e
cd /repo/apps/api
if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
  ./node_modules/.bin/prisma migrate deploy
fi
case "${SEED_MODE:-none}" in
  production) ./node_modules/.bin/tsx .deploy/seed-production.ts ;;
  demo) ./node_modules/.bin/tsx prisma/seed.ts ;;
  none) ;;
  *) echo "unknown SEED_MODE=$SEED_MODE (none | production | demo)" >&2; exit 1 ;;
esac
exec node dist/server.js
