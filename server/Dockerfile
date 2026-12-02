# TaskFlow API. Build from the repo root:  docker build -f server/Dockerfile -t taskflow-api .
FROM node:22-alpine AS deps
WORKDIR /app
# Production uses an external MongoDB, so skip downloading the in-memory MongoDB binary.
ENV MONGOMS_DISABLE_POSTINSTALL=1
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=5050
# tini is PID 1 so SIGTERM from `docker stop` reaches Node and zombie processes are reaped.
RUN apk add --no-cache tini
COPY --from=deps /app/node_modules ./node_modules
COPY server/package.json ./
COPY server/src ./src
USER node
EXPOSE 5050
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "src/index.js"]
