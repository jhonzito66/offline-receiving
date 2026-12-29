# Build from the repository root: docker build -f apps/api/Dockerfile .
FROM node:26-alpine
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY packages/shared/package.json packages/shared/
RUN npm ci --omit=dev --workspace @offline-receiving/api
COPY packages/shared/src packages/shared/src
COPY apps/api/db apps/api/db
COPY apps/api/src apps/api/src
USER node
WORKDIR /app/apps/api
EXPOSE 3000
# exec, so that node receives the stop signal.
CMD ["sh", "-c", "node src/setup-db.ts && exec node src/server.ts"]
