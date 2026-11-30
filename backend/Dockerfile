FROM node:22-bookworm-slim AS build
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl
# The runtime image has Debian's Chromium, so Puppeteer need not download one.
ENV PUPPETEER_SKIP_DOWNLOAD=true
COPY package*.json ./
RUN npm install
COPY . .
RUN npm run build

FROM node:22-bookworm-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl chromium fonts-liberation fonts-noto-core && rm -rf /var/lib/apt/lists/*
# Chromium cannot use its sandbox inside this container. Report pages run without scripts and network access.
ENV PDF_BROWSER_PATH=/usr/bin/chromium PDF_BROWSER_NO_SANDBOX=true
ENV NODE_ENV=production
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/src ./src
COPY --from=build /app/assets ./assets
RUN mkdir -p /app/storage/uploads && chown -R node:node /app/storage
USER node
EXPOSE 4000
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/server.js"]
