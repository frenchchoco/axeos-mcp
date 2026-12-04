# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.4] - 2026-12-04

### Added

- Read tool `get_miner_settings`. Given a configured miner or a host/IP, it calls `GET /api/system/info` and returns the live user-adjustable settings: frequency, core voltage (configured target and measured), nominal voltage, fan speed and auto-fan, manual fan speed, temperature target, screen invert and flip, rotation, display timeout, overheat mode, overclock, ASIC model, stats interval, hostname, and stratum endpoints. This complements `get_miner_status` and `get_miner_statistics` by showing the current config before and after a change (Glama completeness). The tool is read-only and does not write settings.

## [0.1.3] - 2026-12-04

### Changed

- Home Assistant add-on schema: only `MINERS` is required. `AXEOS_MCP_HTTP_TOKEN`, `CKPOOL_URL`, and `CKPOOL_USER` are optional (`password?` / `str?`). Write and overclock flags stay a `0`/`1` list with default `0`, marked optional so the UI does not show a required asterisk.
- Documented every option (required vs optional, what it does, how to set it, and why) in the README and the add-on DOCS.md. The HTTP token and ckpool fields were already optional in the server itself; the add-on schema and the docs now say so clearly.
- README: pointed the Home Assistant add-on section at the add-on DOCS guide for talking to miners from Assist (MCP Client or Extended OpenAI Conversation).

## [0.1.2] - 2026-12-04

### Added

- Optional Streamable HTTP bearer auth via `AXEOS_MCP_HTTP_TOKEN`. When set, `/mcp` requires `Authorization: Bearer <token>` (constant-time compare). Default unauthenticated `/mcp` is unchanged when the variable is unset.
- `GET /health` returns `{"status":"ok","version":"..."}` with no authentication.
- A startup warning when HTTP binds a non-loopback address without a token.
- Multi-stage `Dockerfile` (Node 22 Alpine, non-root, HTTP on `0.0.0.0:8765`, `HEALTHCHECK`) and `.dockerignore`. The GHCR publish workflow is stored outside `.github` until the push token has the `workflow` scope.
- Glama listing badge and a short "Try it on Glama" README section.

## [0.1.1] - 2026-12-04

### Added

- Official MCP Registry metadata: `mcpName` in package.json and a root `server.json` (`io.github.frenchchoco/axeos-mcp`).

## [0.1.0] - 2026-12-04

### Added

- First release of `axeos-mcp`, an MCP server for AxeOS Bitcoin miners and ckpool solo stats.
- Read tools: `list_miners`, `get_miner_status`, `get_fleet_summary`, `get_miner_asic`, `get_miner_statistics`, `get_ckpool_stats`.
- Write tools `set_miner_settings` and `restart_miner`, disabled unless `AXEOS_MCP_ALLOW_WRITE=1`, with hard safety bounds and optional device option-list checks.
- Support for official AxeOS (`/api/system/*`) and NerdQAxe++ (`/api/v2/*` plus legacy v1).
- stdio transport by default, optional Streamable HTTP (`--http` or `AXEOS_MCP_HTTP=1`).
- ckpool readers for local `logs/pool/pool.status` + `logs/users/<address>` and HTTP base URLs.
