#!/bin/sh
# Container start: migrate the database, optionally seed, then run the API (INT-5.2).
set -e
cd /repo/apps/api
if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
  ./node_modules/.bin/prisma migrate deploy
fi
if [ "${RUN_SEED:-false}" = "true" ]; then
  ./node_modules/.bin/tsx prisma/seed.ts
fi
exec node dist/server.js
