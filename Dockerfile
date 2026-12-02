# Marea server: interfaccia web + API, dati cifrati in /data.
# Compilazione sulla piattaforma di build (il risultato è JavaScript puro), immagine finale multi-architettura.
FROM --platform=$BUILDPLATFORM node:22-alpine AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY . .
RUN node scripts/build-server.mjs

FROM node:22-alpine
ARG VERSION=dev
LABEL org.opencontainers.image.title="Marea" \
      org.opencontainers.image.description="Portafoglio ETF e azioni, cifrato, per il tuo server" \
      org.opencontainers.image.source="https://github.com/Rotolino37/marea" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.version="$VERSION"
RUN apk add --no-cache openssl tini \
 && mkdir -p /data && chown node:node /data && chmod 700 /data
WORKDIR /app
COPY --from=build --chown=root:root /src/server-dist/ /app/
ENV NODE_ENV=production MAREA_DATA=/data
USER node
VOLUME ["/data"]
EXPOSE 8443
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 CMD ["node", "/app/server.mjs", "health"]
ENTRYPOINT ["/sbin/tini", "--", "node", "/app/server.mjs"]
CMD ["serve"]
