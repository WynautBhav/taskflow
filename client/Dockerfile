# TaskFlow web: Vite build served by nginx. Build from the repo root:  docker build -f client/Dockerfile -t taskflow-web .
FROM node:22-alpine AS build
WORKDIR /app
COPY client/package.json client/package-lock.json ./
RUN npm ci --ignore-scripts
COPY client/ ./
# Leave VITE_API_URL unset: the browser calls /api on the same origin and nginx forwards it to the API.
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.27-alpine
# The official image fills ${API_UPSTREAM} in templates at start-up (nginx's own $variables are left alone).
ENV API_UPSTREAM=api:5050
COPY client/nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s --retries=5 CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
