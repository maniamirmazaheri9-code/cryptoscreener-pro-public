#!/bin/sh
# CryptoScreener Pro — container entrypoint.
#
# Keeps the preview deployment usable out of the box while never inventing
# configuration the operator did not choose:
#   - an ephemeral session secret is generated when none is provided,
#   - the email-only development sign-in is on unless AUTH_DEV_LOGIN is set,
#   - the SQLite schema is applied, and a failure degrades to guest mode.
set -e

if [ -z "${NEXTAUTH_SECRET}" ]; then
  NEXTAUTH_SECRET="$(node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))")"
  export NEXTAUTH_SECRET
  echo "[entrypoint] NEXTAUTH_SECRET was empty; generated an ephemeral secret for this container."
fi

export DATABASE_URL="${DATABASE_URL:-file:./dev.db}"
export AUTH_DEV_LOGIN="${AUTH_DEV_LOGIN:-1}"

if [ "${AUTH_DEV_LOGIN}" = "1" ]; then
  echo "[entrypoint] Email-only development sign-in is ENABLED (AUTH_DEV_LOGIN=1)."
  echo "[entrypoint] Set AUTH_DEV_LOGIN=0 and configure Google OAuth on a public deployment."
fi

if [ -n "${COINGLASS_API_KEY}" ]; then
  echo "[entrypoint] CoinGlass is configured; net flow and the liquidation heatmap will prefer it."
fi

# Apply the schema. Non-fatal: without a database the app runs in guest mode.
npx prisma migrate deploy >/dev/null 2>&1 \
  || npx prisma db push --skip-generate --accept-data-loss >/dev/null 2>&1 \
  || echo "[entrypoint] Database unavailable — running in guest mode only."

exec npx next start -H 0.0.0.0 -p "${PORT:-8080}"
