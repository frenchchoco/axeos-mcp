# Contributing

Thanks for helping improve `axeos-mcp`.

## Development

Requirements: Node.js 20 or later.

```bash
git clone https://github.com/frenchchoco/axeos-mcp.git
cd axeos-mcp
npm install
npm test
npm run lint
npm run build
```

Run the server locally over stdio (what Claude Desktop and Cursor use):

```bash
MINERS=gamma@192.168.1.50 node dist/index.js
```

Optional Streamable HTTP:

```bash
MINERS=gamma@192.168.1.50 node dist/index.js --http
```

## Project rules

- Use only HTTP endpoints that exist in official AxeOS ([ESP-Miner `openapi.yaml`](https://github.com/bitaxeorg/ESP-Miner/blob/master/main/http_server/openapi.yaml)) or NerdQAxe++ ([`docs/API.md`](https://github.com/shufps/ESP-Miner-NerdQAxePlus/blob/develop/docs/API.md)). Document fork differences rather than inventing a unified API that neither firmware implements.
- Keep the default mode read-only. New write tools must be gated on `AXEOS_MCP_ALLOW_WRITE` and include safety bounds.
- Tests should mock HTTP and filesystem I/O with fixtures. Do not target a real miner from CI.
- Use placeholder IPs such as `192.168.1.50` and example addresses such as `bc1qexample...` in docs and fixtures. No secrets.

## Pull requests

Open PRs against `main`. Include tests for new behavior and a `CHANGELOG.md` entry under Unreleased (or the next version). The CI workflow runs lint, tests, typecheck, and build on Node 20 and 22.
