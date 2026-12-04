#!/usr/bin/env node
import { loadConfig } from "./config.js";
import { SERVER_NAME, SERVER_VERSION, startHttp, startStdio } from "./server.js";

function printHelp(): void {
  const text = `${SERVER_NAME} v${SERVER_VERSION}

MCP server for AxeOS Bitcoin miners (Bitaxe, NerdQAxe++) and ckpool solo stats.

Usage:
  axeos-mcp              Start over stdio (default, for Claude Desktop / Cursor)
  axeos-mcp --http       Start Streamable HTTP on 127.0.0.1:8765/mcp
  axeos-mcp --help       Show this help

Environment:
  MINERS                 name@host list, e.g. gamma@192.168.1.50,nerdqaxe@192.168.1.51
  AXEOS_MCP_CONFIG       Path to JSON config (see examples/miners.example.json)
  AXEOS_MCP_ALLOW_WRITE  Set to 1 to enable set_miner_settings and restart_miner
  AXEOS_MCP_ALLOW_OVERCLOCK  Set to 1 to allow values outside device option lists
  AXEOS_MCP_TOTP         Optional TOTP for NerdQAxe++ writes when OTP is enabled
  AXEOS_MCP_OTP_SESSION  Optional OTP session token for NerdQAxe++ writes
  CKPOOL_LOG_DIR         Local ckpool logs directory (pool/pool.status, users/<addr>)
  CKPOOL_URL             HTTP base, e.g. https://solo.ckpool.org
  CKPOOL_USER            Default payout address for get_ckpool_stats
  AXEOS_MCP_HTTP         Set to 1 to start Streamable HTTP instead of stdio
  AXEOS_MCP_HTTP_HOST    Bind address (default 127.0.0.1)
  AXEOS_MCP_HTTP_PORT    Bind port (default 8765)
  AXEOS_MCP_HTTP_TOKEN   Optional bearer token required on /mcp when set
  AXEOS_MCP_TIMEOUT_MS   HTTP timeout in milliseconds (default 8000)
`;
  process.stderr.write(text);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) {
    printHelp();
    return;
  }

  const config = loadConfig(process.env);
  const wantHttp = args.includes("--http") || config.http.enabled;
  if (wantHttp) {
    if (args.includes("--http")) config.http.enabled = true;
    await startHttp(config);
    return;
  }
  await startStdio(config);
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(message);
  process.exit(1);
});
