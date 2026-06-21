# ── Build stage ───────────────────────────────────────
FROM node:24-alpine AS build
WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
RUN npx prisma generate
RUN npm run build

# Prune dev dependencies for the runtime image.
RUN npm prune --omit=dev

# ── Runtime stage ─────────────────────────────────────
FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production

COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma ./prisma
COPY package*.json ./

EXPOSE 8000
# Drop root: the official node image ships a non-root `node` user.
USER node
# The same image runs as web or worker; override CMD for the worker process.
CMD ["node", "dist/main.js"]
