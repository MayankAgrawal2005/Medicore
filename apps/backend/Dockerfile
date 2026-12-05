FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/backend/package.json apps/backend/
COPY apps/frontend/package.json apps/frontend/

RUN npm ci --workspace=@medicore/shared --workspace=@medicore/backend --include-workspace-root

COPY packages/shared packages/shared
COPY apps/backend apps/backend
COPY docs/api/openapi.yaml docs/api/openapi.yaml

RUN npm --workspace=@medicore/shared run build \
 && npm --workspace=@medicore/backend exec -- prisma generate \
 && npm --workspace=@medicore/backend run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

RUN addgroup -S medicore && adduser -S medicore -G medicore

COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/shared ./packages/shared
COPY --from=builder /app/apps/backend/package.json ./apps/backend/package.json
COPY --from=builder /app/apps/backend/dist ./apps/backend/dist
COPY --from=builder /app/apps/backend/prisma ./apps/backend/prisma
COPY --from=builder /app/docs/api/openapi.yaml ./docs/api/openapi.yaml

USER medicore
EXPOSE 4000

HEALTHCHECK --interval=10s --timeout=5s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:4000/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "apps/backend/dist/server.js"]
