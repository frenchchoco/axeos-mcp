# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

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
