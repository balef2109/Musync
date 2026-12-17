FROM node:26-alpine AS web
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
RUN npm ci
COPY . .
RUN npm run build

FROM node:26-alpine
WORKDIR /app
ENV NODE_ENV=production MUSYNC_MUSIC_DIR=/music MUSYNC_DATA_DIR=/data
COPY package.json package-lock.json ./
COPY server/package.json server/
RUN npm ci --omit=dev --workspace server && npm cache clean --force
COPY server/src server/src
COPY src/lib/tags.ts src/lib/
COPY --from=web /app/dist dist
VOLUME /data
EXPOSE 3737
HEALTHCHECK --interval=1m --timeout=5s --start-period=20s CMD node -e "fetch('http://127.0.0.1:3737/api/status').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "server/src/container.ts"]
