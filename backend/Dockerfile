# Multi-stage production Dockerfile for FleetPulse NestJS backend (node:22-alpine, non-root)
FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY prisma ./prisma
RUN npx prisma generate
COPY tsconfig*.json nest-cli.json ./
COPY src ./src
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
RUN addgroup -S fleetpulse && adduser -S fleetpulse -G fleetpulse
COPY --from=builder /app/package*.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/prisma ./prisma
RUN mkdir -p /app/downloads && chown -R fleetpulse:fleetpulse /app
USER fleetpulse
EXPOSE 3011
HEALTHCHECK --interval=15s --timeout=5s --retries=5 CMD wget -qO- http://localhost:3011/api/health || exit 1
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/main.js"]
