FROM node:20-alpine AS base
WORKDIR /app
ENV NODE_ENV=production

COPY backend/package*.json ./
RUN if [ -f package-lock.json ]; then npm ci --omit=dev; else npm install --omit=dev; fi && npm cache clean --force

COPY backend/src ./src
COPY backend/migrations ./migrations
COPY backend/migrations_pg ./migrations_pg

RUN addgroup -S nexora && adduser -S nexora -G nexora && chown -R nexora:nexora /app
USER nexora

EXPOSE 3000
CMD ["node", "src/index.js"]
