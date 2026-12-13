FROM node:22-bookworm-slim AS web
WORKDIR /build
COPY frontend/package*.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM node:22-bookworm-slim AS runtime
WORKDIR /app/backend
COPY backend/package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund && mkdir /app/data && chown node:node /app/data
COPY backend/server.js ./
COPY backend/scripts/ scripts/
COPY backend/src/ src/
COPY --from=web /build/dist /app/frontend/dist
ENV NODE_ENV=production HOST=0.0.0.0 PORT=5000 DATA_DIR=/app/data
USER node
EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/v1/health').then(response=>process.exit(response.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node","server.js"]
