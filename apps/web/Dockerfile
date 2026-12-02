FROM node:22-alpine AS build
WORKDIR /app
COPY . .
RUN npm ci && npm run build -w @skycinema/web
FROM nginx:alpine
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 80
