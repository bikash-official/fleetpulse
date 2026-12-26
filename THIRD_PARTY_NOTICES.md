# Third-Party Notices & Open Source Attribution

FleetPulse runs these open-source infrastructure components as isolated Docker services; the FleetPulse application code in `/backend`, `/fleet-platform`, and `/apps` is original.

## Docker Infrastructure Services

| Component | Docker Image | License | Usage in FleetPulse |
|---|---|---|---|
| **Traccar Server** | `traccar/traccar:6.18.1` | [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0) | Isolated GPS protocol ingestion container accessed solely via REST/HTTP over the private Docker network |
| **PostgreSQL** | `postgres:15-alpine` | [PostgreSQL License](https://www.postgresql.org/about/licence/) | Primary multi-tenant relational database |
| **Redis** | `redis:7-alpine` | [RSALv2 / SSPLv1 / BSD-3-Clause](https://redis.io/legal/licenses/) (v7.x) | Pub/sub fan-out and BullMQ background job queues |
| **Nginx** | `nginx:1.27-alpine` | [2-clause BSD License](https://nginx.org/LICENSE) | Production TLS reverse proxy, CSP headers, and rate limiting |

## Notable Application Runtime Libraries

| Ecosystem / Package | License | Purpose |
|---|---|---|
| Next.js, React, Tailwind CSS, MapLibre GL JS, Recharts, Lucide React, `@dnd-kit`, `cmdk`, `hls.js`, `next-intl`, `axe-core` | MIT / BSD-3-Clause / ISC | Frontend PWA & analytics UI |
| NestJS, Prisma, BullMQ, `ioredis`, `web-push`, `bcryptjs`, `jsonwebtoken`, `pdfmake`, `exceljs`, `@node-saml/node-saml`, `openid-client` | MIT / Apache 2.0 | Backend API, exports, auth, and Web Push |
| Expo SDK 52, React Native | MIT | Cross-platform Driver & Manager mobile apps |

## Compliance Statement
- **Traccar (Apache License 2.0):** Copyright Anton Tananaev and Traccar contributors. FleetPulse does **not** fork, modify, redistribute, or embed Traccar Java source code. FleetPulse communicates with the unmodified upstream container (`traccar/traccar:6.18.1`) strictly over internal HTTP/REST APIs and never exposes its admin port (`8082`) publicly.
- For full license texts of npm dependencies, inspect the respective `node_modules/<package>/LICENSE` files.
