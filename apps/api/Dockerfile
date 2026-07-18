FROM node:22-bookworm AS builder

ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH

RUN corepack enable && corepack prepare pnpm@10.12.1 --activate

WORKDIR /workspace

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY apps/agent-connector/package.json apps/agent-connector/package.json
COPY packages/contracts/package.json packages/contracts/package.json

RUN pnpm install --frozen-lockfile

COPY . .

RUN node apps/api/scripts/sync-postgres-schema.cjs --check \
  && pnpm --filter api exec prisma generate --schema prisma/postgresql/schema.prisma \
  && pnpm --filter contracts build \
  && pnpm --filter agent-connector build \
  && pnpm --filter agent-connector package:portable \
  && pnpm --filter api build

FROM node:22-bookworm AS runtime

WORKDIR /workspace

ENV NODE_ENV=production
ENV PORT=3001

COPY --from=builder /workspace/node_modules ./node_modules
COPY --from=builder /workspace/apps/api/node_modules ./apps/api/node_modules
COPY --from=builder /workspace/apps/api/package.json ./apps/api/package.json
COPY --from=builder /workspace/apps/api/dist ./apps/api/dist
COPY --from=builder /workspace/apps/api/prisma ./apps/api/prisma
COPY --from=builder /workspace/apps/api/scripts ./apps/api/scripts
COPY --from=builder /workspace/apps/api/assets ./apps/api/assets
COPY --from=builder /workspace/packages/contracts/package.json ./packages/contracts/package.json
COPY --from=builder /workspace/packages/contracts/dist ./packages/contracts/dist
COPY --from=builder /workspace/packages/contracts/node_modules ./packages/contracts/node_modules

EXPOSE 3001

CMD ["node", "apps/api/dist/src/main.js"]
