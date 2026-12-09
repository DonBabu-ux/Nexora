FROM node:20-alpine AS base
WORKDIR /app
ENV NODE_ENV=production

# Dependencies (backend)
COPY backend/package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Backend app
COPY backend/src ./src
COPY backend/migrations ./migrations
# Frontend static assets (served by backend)
COPY frontend ./frontend

# Non-root
RUN addgroup -S nexora && adduser -S nexora -G nexora && chown -R nexora:nexora /app
USER nexora

EXPOSE 3000
CMD ["node", "src/index.js"]
