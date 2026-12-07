FROM node:24-alpine AS frontend
WORKDIR /build
COPY package*.json .
RUN npm ci
COPY src/ src/
RUN npm run build

FROM php:8.4-cli
RUN docker-php-ext-install pdo_mysql
WORKDIR /app
RUN mkdir -p /app/var/private-payments && chown -R www-data:www-data /app/var
COPY public/index.php public/index.php
COPY src/*.php src/
COPY bin/ bin/
COPY migrations/ migrations/
COPY --from=frontend /build/public/assets/ public/assets/
USER www-data
CMD ["php", "-d", "upload_max_filesize=10M", "-d", "post_max_size=12M", "-d", "display_errors=0", "-d", "log_errors=1", "-d", "error_log=/proc/self/fd/2", "-S", "0.0.0.0:8000", "-t", "public", "public/index.php"]
