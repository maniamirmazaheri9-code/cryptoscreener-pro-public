# syntax=docker/dockerfile:1
# CryptoScreener Pro — production image (Next.js 14 App Router, server app).

FROM node:20-alpine AS base
RUN apk add --no-cache libc6-compat openssl
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# --- dependencies ------------------------------------------------------------
FROM base AS deps
ENV DATABASE_URL="file:./dev.db"
COPY package.json ./
COPY prisma ./prisma
RUN npm install --no-audit --no-fund

# --- build -------------------------------------------------------------------
FROM base AS builder
ENV NODE_ENV=production
ENV DATABASE_URL="file:./dev.db"
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# --- runtime -----------------------------------------------------------------
FROM base AS runner
ENV NODE_ENV=production
ENV PORT=8080
ENV DATABASE_URL="file:./dev.db"
WORKDIR /app

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/public ./public
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/next.config.mjs ./next.config.mjs
COPY docker-entrypoint.sh ./docker-entrypoint.sh

EXPOSE 8080

# The entrypoint generates a session secret when none was supplied, enables the
# email-only development sign-in unless AUTH_DEV_LOGIN says otherwise, applies
# the SQLite schema (non-fatal) and then starts the server. Any database failure
# leaves the app in guest mode, which is fully functional.
CMD ["sh", "docker-entrypoint.sh"]
