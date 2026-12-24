FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/package.json
COPY packages/contracts/package.json packages/contracts/package.json
COPY packages/service-kit/package.json packages/service-kit/package.json
COPY services/core/package.json services/core/package.json
COPY services/payment/package.json services/payment/package.json
COPY services/notification/package.json services/notification/package.json
RUN npm ci
COPY . .
ARG WORKSPACE
RUN npm run build -w @skycinema/$WORKSPACE && npm prune --omit=dev

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app/package.json /app/package-lock.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/packages/contracts ./packages/contracts
COPY --from=build --chown=node:node /app/packages/service-kit ./packages/service-kit
ARG WORKSPACE
COPY --from=build --chown=node:node /app/services/$WORKSPACE ./services/$WORKSPACE
ENV SERVICE=$WORKSPACE
USER node
CMD ["sh", "-c", "cd /app/services/$SERVICE && exec node dist/server.js"]
