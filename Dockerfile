# DoqSeal dashboard — Azure App Service (container)
FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# NEXT_PUBLIC_* vars are baked at build time for client bundles.
# BACKEND_INTERNAL_URL is read at runtime for server-side backend calls.
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_ESIGN_ENABLED=false
ARG NEXT_PUBLIC_COLLECT_URL=https://app.doqseal.com
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_ESIGN_ENABLED=$NEXT_PUBLIC_ESIGN_ENABLED
ENV NEXT_PUBLIC_COLLECT_URL=$NEXT_PUBLIC_COLLECT_URL
ENV NEXT_TELEMETRY_DISABLED=1

RUN npm run build

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
# BACKEND_INTERNAL_URL can be set at container runtime (e.g. http://backend:3030/api/v1.0.0/)
# to override or supplement the build-time NEXT_PUBLIC_API_URL for server-side calls.
# If not set, falls back to NEXT_PUBLIC_API_URL.

RUN addgroup --system --gid 1001 nodejs \
  && adduser --system --uid 1001 nextjs

COPY --from=build /app/public ./public
COPY --from=build --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=build --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs
EXPOSE 3000
CMD ["node", "server.js"]
