# wandtools.com self-host image: build the static site, serve with nginx.
#   docker run -p 8080:80 ghcr.io/lingzidi/wandtools
FROM node:20-alpine AS build
WORKDIR /app
COPY package.json ./
COPY scripts/ scripts/
COPY public/ public/
RUN node scripts/build.mjs

FROM nginx:alpine
COPY --from=build /app/dist/ /usr/share/nginx/html/
# SPA-style tool pages are real directories; unknown paths get the site 404.
RUN printf 'server {\n  listen 80;\n  root /usr/share/nginx/html;\n  index index.html;\n  error_page 404 /404.html;\n  location / { try_files $uri $uri/ =404; }\n  location /assets/ { expires 1d; add_header Cache-Control "public, stale-while-revalidate=604800"; }\n}\n' \
    > /etc/nginx/conf.d/default.conf
EXPOSE 80
