FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
# The npm bundled with Node 22 (npm 10) rejects this lockfile over an optional peer dependency of
# wrangler, so install with a newer npm.
RUN npm install -g npm@11 && npm ci
COPY . .
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
COPY package*.json ./
RUN npm install -g npm@11 && npm ci --omit=dev
COPY --from=builder /app/dist ./dist
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://localhost:3000/api/health || exit 1
CMD ["node", "dist/server/server/index.js"]
