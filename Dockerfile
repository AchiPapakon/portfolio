FROM node:22.24.0-bookworm-slim AS build
ENV CI=true
RUN npm install --global --ignore-scripts --no-audit --no-fund pnpm@10.34.10

WORKDIR /app/frontend-apps
COPY frontend-apps/package.json frontend-apps/pnpm-lock.yaml frontend-apps/pnpm-workspace.yaml ./
COPY frontend-apps/jane-doe/package.json ./jane-doe/
COPY frontend-apps/portfolio-spa/package.json ./portfolio-spa/
COPY frontend-apps/property-management/package.json ./property-management/
COPY frontend-apps/schedules/package.json ./schedules/
COPY frontend-apps/shared/package.json ./shared/
RUN --mount=type=cache,id=portfolio-pnpm,target=/pnpm/store \
    pnpm install --store-dir=/pnpm/store --frozen-lockfile --ignore-scripts

WORKDIR /app/server
COPY server/package.json server/pnpm-lock.yaml ./
RUN --mount=type=cache,id=portfolio-pnpm,target=/pnpm/store \
    pnpm install --store-dir=/pnpm/store --frozen-lockfile --ignore-scripts

# Build one SPA at a time to keep memory usage down on the droplet.
COPY types /app/types
COPY frontend-apps /app/frontend-apps
RUN pnpm --dir /app/frontend-apps -r --workspace-concurrency=1 run build
COPY server/tsconfig*.json server/nest-cli.json ./
COPY server/src ./src
RUN pnpm run build

FROM build AS production-deps
WORKDIR /prod
COPY server/package.json server/pnpm-lock.yaml ./
RUN --mount=type=cache,id=portfolio-pnpm,target=/pnpm/store \
    pnpm install --store-dir=/pnpm/store --prod --frozen-lockfile --ignore-scripts && \
    pnpm rebuild better-sqlite3 && \
    node -e "require('better-sqlite3')(':memory:').close()"

FROM node:22.24.0-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app/server
RUN install -d -m 0700 -o node -g node /var/lib/portfolio
COPY --from=production-deps /prod/node_modules ./node_modules
COPY --from=build /app/server/dist ./dist
COPY --from=build /app/frontend-apps/jane-doe/dist /app/frontend-apps/jane-doe/dist
COPY --from=build /app/frontend-apps/portfolio-spa/dist /app/frontend-apps/portfolio-spa/dist
COPY --from=build /app/frontend-apps/property-management/dist /app/frontend-apps/property-management/dist
COPY --from=build /app/frontend-apps/schedules/dist /app/frontend-apps/schedules/dist
USER node
EXPOSE 3000 3001
CMD ["node", "dist/server/src/main.js"]
