# Multi-stage production Dockerfile for FleetPulse Next.js 16 frontend (standalone, non-root)
FROM node:24-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
ARG NEXT_PUBLIC_API_URL=https://fleetpulse-api-production.up.railway.app
ARG NEXT_PUBLIC_WS_URL=wss://fleetpulse-api-production.up.railway.app
ARG NEXT_PUBLIC_DEFAULT_TENANT_ID=tenant_fleetpulse_sydney
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL}
ENV NEXT_PUBLIC_WS_URL=${NEXT_PUBLIC_WS_URL}
ENV NEXT_PUBLIC_DEFAULT_TENANT_ID=${NEXT_PUBLIC_DEFAULT_TENANT_ID}
RUN npm run build

FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
RUN addgroup -S fleetpulse && adduser -S fleetpulse -G fleetpulse
COPY --from=builder --chown=fleetpulse:fleetpulse /app/.next/standalone ./
COPY --from=builder --chown=fleetpulse:fleetpulse /app/.next/static ./.next/static
COPY --from=builder --chown=fleetpulse:fleetpulse /app/public ./public
USER fleetpulse
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --retries=5 CMD wget -qO- http://127.0.0.1:3000/login || exit 1
CMD ["node", "server.js"]
