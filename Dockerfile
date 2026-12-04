# syntax=docker/dockerfile:1

# Build and runtime use Node 22 (current LTS). The package requires Node >= 20.
FROM node:22-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json ./
COPY src ./src
RUN npm run build \
  && npm prune --omit=dev

FROM node:22-alpine AS runtime
WORKDIR /app

RUN addgroup -S axeos \
  && adduser -S axeos -G axeos

COPY --from=build --chown=axeos:axeos /app/package.json /app/package-lock.json ./
COPY --from=build --chown=axeos:axeos /app/node_modules ./node_modules
COPY --from=build --chown=axeos:axeos /app/dist ./dist

ENV NODE_ENV=production \
    AXEOS_MCP_HTTP=1 \
    AXEOS_MCP_HTTP_HOST=0.0.0.0 \
    AXEOS_MCP_HTTP_PORT=8765

USER axeos
EXPOSE 8765

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.AXEOS_MCP_HTTP_PORT||8765)+'/health').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

LABEL org.opencontainers.image.source="https://github.com/frenchchoco/axeos-mcp" \
      org.opencontainers.image.url="https://github.com/frenchchoco/axeos-mcp" \
      org.opencontainers.image.title="axeos-mcp" \
      org.opencontainers.image.description="MCP server for AxeOS Bitcoin miners (Bitaxe, NerdQAxe++) and ckpool stats" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.vendor="frenchchoco"

CMD ["node", "dist/index.js", "--http"]
