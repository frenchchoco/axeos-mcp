# Security Policy

## What this server can do

`axeos-mcp` is a local MCP process. It talks to miners on your LAN and, if configured, to a ckpool log directory or HTTP stats URL.

- Read tools only fetch status from hosts you configure (`MINERS` / `AXEOS_MCP_CONFIG`) or pass as a miner locator.
- Write tools (`set_miner_settings`, `restart_miner`) are **disabled by default**. They activate only when `AXEOS_MCP_ALLOW_WRITE=1` is set in the server environment.
- Even with writes enabled, frequency, core voltage, fan speed, and temperature targets are rejected outside hard bounds (see the README). Values outside the device's published option lists also require `AXEOS_MCP_ALLOW_OVERCLOCK=1`.
- Official AxeOS and NerdQAxe++ HTTP APIs themselves typically accept requests only from RFC 1918 / local sources. This server does not bypass that.
- Streamable HTTP (`--http` / `AXEOS_MCP_HTTP=1`) has no authentication unless `AXEOS_MCP_HTTP_TOKEN` is set. The CLI still binds `127.0.0.1` by default. Binding a non-loopback address without a token logs a warning at startup. `GET /health` is unauthenticated and returns only status and version.

## Secrets

Never commit or paste:

- TOTP codes or `AXEOS_MCP_OTP_SESSION` tokens (needed for NerdQAxe++ writes when OTP is enabled on the device)
- `AXEOS_MCP_HTTP_TOKEN` bearer tokens
- Wi-Fi passwords, stratum passwords, or wallet addresses you want to keep private
- Real production IPs if you would rather keep your network layout off the public internet

Prefer environment variables or a config file with restricted permissions. The MCP process logs to stderr and does not print TOTP, session, or HTTP bearer values.

## Reporting a vulnerability

Please open a private advisory on GitHub, or email the maintainer through the contact listed on the GitHub profile, rather than filing a public issue for security-sensitive reports. We will acknowledge the report and work on a fix before any disclosure.
