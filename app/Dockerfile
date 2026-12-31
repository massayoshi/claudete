# Builds the website, then runs the PostgreSQL-backed server that serves it.
FROM node:24-alpine AS web
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-alpine
WORKDIR /srv
COPY server/package.json server/package-lock.json server/
RUN cd server && npm ci --omit=dev
COPY server/src server/src
COPY server/migrations server/migrations
COPY --from=web /app/dist dist
ENV NODE_ENV=production PORT=3000 STATIC_DIR=/srv/dist
EXPOSE 3000
USER node
CMD ["node", "server/src/index.ts"]
