# Multi-stage production Dockerfile for FleetPulse Next.js 16 frontend (standalone, non-root)
FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
ARG NEXT_PUBLIC_API_URL=https://app.fleetpulse.com.au
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL}
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
RUN addgroup -S fleetpulse && adduser -S fleetpulse -G fleetpulse
COPY --from=builder --chown=fleetpulse:fleetpulse /app/.next/standalone ./
COPY --from=builder --chown=fleetpulse:fleetpulse /app/.next/static ./.next/static
COPY --from=builder --chown=fleetpulse:fleetpulse /app/public ./public
USER fleetpulse
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --retries=5 CMD wget -qO- http://localhost:3000/login || exit 1
CMD ["node", "server.js"]
