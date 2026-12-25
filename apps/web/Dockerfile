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
ARG VITE_ENABLE_PREVIEW=false
ENV VITE_ENABLE_PREVIEW=$VITE_ENABLE_PREVIEW
RUN npm run build -w @skycinema/web

FROM nginxinc/nginx-unprivileged:alpine
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 8080
