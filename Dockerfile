FROM node:22-alpine AS build
WORKDIR /app
COPY . .
RUN npm ci
ARG WORKSPACE
RUN npm run build -w @skycinema/$WORKSPACE
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app /app
ARG WORKSPACE
ENV SERVICE=$WORKSPACE
USER node
CMD ["sh", "-c", "npm run db:migrate -w @skycinema/$SERVICE && npm run db:seed -w @skycinema/$SERVICE && npm run start -w @skycinema/$SERVICE"]
