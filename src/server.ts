import { randomUUID, timingSafeEqual } from "node:crypto";
import { createServer as createHttpServer, type IncomingMessage, type ServerResponse, type Server as HttpServer } from "node:http";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import type { AppConfig } from "./types.js";
import {
  formatToolError,
  getFleetSummary,
  getMinerAsic,
  getMinerSettings,
  getMinerStatistics,
  getMinerStatus,
  listMiners,
  restartMiner,
  setMinerSettings,
  type RuntimeDeps,
} from "./tools/miners.js";
import { getCkpoolStats } from "./tools/ckpool.js";

export const SERVER_NAME = "axeos-mcp";
export const SERVER_VERSION = "0.1.3";

const minerArg = z
  .string()
  .optional()
  .describe(
    "Configured miner name, or a locator such as gamma@192.168.1.50 / 192.168.1.50. Optional if exactly one miner is configured.",
  );

function jsonResult(data: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
  };
}

function errorResult(err: unknown) {
  return {
    content: [{ type: "text" as const, text: formatToolError(err) }],
    isError: true,
  };
}

export function createServer(deps: RuntimeDeps): McpServer {
  const server = new McpServer({
    name: SERVER_NAME,
    version: SERVER_VERSION,
  });

  server.registerTool(
    "list_miners",
    {
      description:
        "List miners configured via MINERS or AXEOS_MCP_CONFIG. Does not contact the devices. Also reports whether write tools are enabled.",
      inputSchema: z.object({}),
    },
    async () => {
      try {
        return jsonResult(listMiners(deps));
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "get_miner_status",
    {
      description:
        "Read live status from one AxeOS or NerdQAxe++ miner via GET /api/system/info: hashrate, temperatures, VR temp, power, efficiency (J/TH), best difficulty, shares, uptime, and fan.",
      inputSchema: z.object({ miner: minerArg }),
    },
    async ({ miner }) => {
      try {
        return jsonResult(await getMinerStatus(deps, miner));
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "get_fleet_summary",
    {
      description:
        "Poll every configured miner and return a fleet summary: online/offline counts, total hashrate and power, average J/TH, hottest chip temp, and per-miner status.",
      inputSchema: z.object({}),
    },
    async () => {
      try {
        return jsonResult(await getFleetSummary(deps));
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "get_miner_asic",
    {
      description:
        "Read the ASIC model and official frequency/voltage option lists. Official AxeOS: GET /api/system/asic. NerdQAxe++: GET /api/v2/settings. Use this before calling set_miner_settings.",
      inputSchema: z.object({ miner: minerArg }),
    },
    async ({ miner }) => {
      try {
        return jsonResult(await getMinerAsic(deps, miner));
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "get_miner_settings",
    {
      description:
        "Read the live user-adjustable settings from one miner via GET /api/system/info: frequency, core voltage (configured target and measured), fan speed and auto-fan, manual fan speed, temperature target, screen invert/flip, rotation, overheat mode, overclock, ASIC model, stats interval, hostname, and stratum endpoints. Use this to see the current config before or after set_miner_settings. Does not change the device. Option lists remain on get_miner_asic; telemetry remains on get_miner_status.",
      inputSchema: z.object({ miner: minerArg }),
    },
    async ({ miner }) => {
      try {
        return jsonResult(await getMinerSettings(deps, miner));
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "get_miner_statistics",
    {
      description:
        "Read historical telemetry. Official AxeOS: GET /api/system/statistics (requires statsFrequency > 0). NerdQAxe++: GET /api/v2/dashboard or GET /api/system/info with ts/cur query parameters.",
      inputSchema: z.object({
        miner: minerArg,
        columns: z
          .array(z.string())
          .optional()
          .describe(
            "AxeOS statistics columns, e.g. hashrate, asicTemp, vrTemp, power. Ignored on NerdQAxe++ history endpoints.",
          ),
        limit: z.number().int().positive().max(1000).optional().describe("Max history points on NerdQAxe++ dashboard."),
      }),
    },
    async (args) => {
      try {
        return jsonResult(await getMinerStatistics(deps, args));
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "set_miner_settings",
    {
      description:
        "Change frequency (MHz), core voltage (mV), fan speed, auto-fan, or temperature target. Disabled unless AXEOS_MCP_ALLOW_WRITE=1. Values are checked against hard safety bounds and, when available, the device option lists. NerdQAxe++ devices with OTP enabled also need AXEOS_MCP_TOTP or AXEOS_MCP_OTP_SESSION.",
      inputSchema: z.object({
        miner: minerArg,
        frequency: z.number().optional().describe("ASIC frequency in MHz."),
        coreVoltage: z.number().optional().describe("ASIC core voltage in millivolts."),
        fanspeed: z.number().optional().describe("Manual fan speed percent (0-100). Implies autofanspeed=0 unless autofanspeed is also set."),
        autofanspeed: z.boolean().optional().describe("true = automatic fan control, false = manual."),
        temptarget: z.number().optional().describe("PID temperature target in °C (used with automatic fan control)."),
      }),
    },
    async (args) => {
      try {
        return jsonResult(await setMinerSettings(deps, args));
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "restart_miner",
    {
      description:
        "Restart a miner via POST /api/system/restart. Disabled unless AXEOS_MCP_ALLOW_WRITE=1. NerdQAxe++ devices with OTP enabled need AXEOS_MCP_TOTP or AXEOS_MCP_OTP_SESSION.",
      inputSchema: z.object({ miner: minerArg }),
    },
    async ({ miner }) => {
      try {
        return jsonResult(await restartMiner(deps, miner));
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "get_ckpool_stats",
    {
      description:
        "Read ckpool solo-pool stats from a local logs directory (pool/pool.status and users/<address>) or from an HTTP base URL such as https://solo.ckpool.org. pool.status is three JSON lines and is merged automatically.",
      inputSchema: z.object({
        user: z
          .string()
          .optional()
          .describe("Payout address or ckpool user to load. Defaults to CKPOOL_USER when set."),
        includePool: z
          .boolean()
          .optional()
          .describe("Also read pool-wide pool.status. Defaults to true."),
      }),
    },
    async (args) => {
      try {
        return jsonResult(await getCkpoolStats(deps, args));
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  return server;
}

export async function startStdio(config: AppConfig): Promise<void> {
  const server = createServer({ config });
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error(
    `${SERVER_NAME} v${SERVER_VERSION} on stdio (${config.miners.length} miner${config.miners.length === 1 ? "" : "s"}, writes ${config.allowWrite ? "ENABLED" : "disabled"})`,
  );
}

function jsonResponse(
  res: ServerResponse,
  status: number,
  body: unknown,
  extraHeaders?: Record<string, string>,
): void {
  res.writeHead(status, { "Content-Type": "application/json", ...extraHeaders });
  res.end(JSON.stringify(body));
}

export function isLoopbackHost(host: string): boolean {
  const h = host.trim().toLowerCase();
  if (h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "::ffff:127.0.0.1") return true;
  if (h === "0:0:0:0:0:0:0:1") return true;
  if (/^127(?:\.\d{1,3}){3}$/.test(h)) return true;
  return false;
}

export function unauthorizedBindWarning(host: string, token: string | undefined): string | undefined {
  if (token || isLoopbackHost(host)) return undefined;
  return (
    `Warning: HTTP is bound to ${host} without AXEOS_MCP_HTTP_TOKEN. ` +
    "This process is not an authenticated API gateway. Set a bearer token or bind 127.0.0.1."
  );
}

export function bearerMatches(header: string | string[] | undefined, expected: string): boolean {
  const raw = Array.isArray(header) ? header[0] : header;
  if (!raw) return false;
  const match = raw.match(/^Bearer\s+(\S+)/i);
  if (!match) return false;
  const provided = match[1];
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) {
    timingSafeEqual(b, b);
    return false;
  }
  return timingSafeEqual(a, b);
}

function authorizeMcp(req: IncomingMessage, res: ServerResponse, token: string | undefined): boolean {
  if (!token) return true;
  if (bearerMatches(req.headers.authorization, token)) return true;
  jsonResponse(res, 401, { error: "Unauthorized" }, { "WWW-Authenticate": "Bearer" });
  return false;
}

function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      if (chunks.length === 0) {
        resolve(undefined);
        return;
      }
      const raw = Buffer.concat(chunks).toString("utf8");
      try {
        resolve(JSON.parse(raw) as unknown);
      } catch (err) {
        reject(err);
      }
    });
    req.on("error", reject);
  });
}

export function createMcpHttpServer(config: AppConfig): HttpServer {
  const transports = new Map<string, StreamableHTTPServerTransport>();

  return createHttpServer(async (req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);

    if (url.pathname === "/health") {
      if (req.method !== "GET" && req.method !== "HEAD") {
        jsonResponse(res, 405, { error: "Method not allowed" }, { Allow: "GET, HEAD" });
        return;
      }
      if (req.method === "HEAD") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end();
        return;
      }
      jsonResponse(res, 200, { status: "ok", version: SERVER_VERSION });
      return;
    }

    if (url.pathname !== "/mcp") {
      jsonResponse(res, 404, { error: "Not found. MCP is at POST/GET/DELETE /mcp" });
      return;
    }

    if (!authorizeMcp(req, res, config.http.token)) {
      return;
    }

    try {
      if (req.method === "POST") {
        const body = await readJsonBody(req);
        const sessionId = req.headers["mcp-session-id"];
        const existing = typeof sessionId === "string" ? transports.get(sessionId) : undefined;

        if (existing) {
          await existing.handleRequest(req, res, body);
          return;
        }

        if (!isInitializeRequest(body)) {
          jsonResponse(res, 400, {
            error: "Missing or unknown MCP session. Send an initialize request first.",
          });
          return;
        }

        const transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: () => randomUUID(),
          onsessioninitialized: (sid) => {
            transports.set(sid, transport);
          },
        });
        transport.onclose = () => {
          const sid = transport.sessionId;
          if (sid) transports.delete(sid);
        };
        const server = createServer({ config });
        await server.connect(transport);
        await transport.handleRequest(req, res, body);
        return;
      }

      if (req.method === "GET" || req.method === "DELETE") {
        const sessionId = req.headers["mcp-session-id"];
        const transport = typeof sessionId === "string" ? transports.get(sessionId) : undefined;
        if (!transport) {
          jsonResponse(res, 400, { error: "Missing or unknown MCP session" });
          return;
        }
        await transport.handleRequest(req, res);
        return;
      }

      jsonResponse(res, 405, { error: "Method not allowed" }, { Allow: "GET, POST, DELETE" });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (!res.headersSent) {
        jsonResponse(res, 500, { error: message });
        return;
      }
      res.end(JSON.stringify({ error: message }));
    }
  });
}

export async function startHttp(config: AppConfig): Promise<HttpServer> {
  const httpServer = createMcpHttpServer(config);
  const warning = unauthorizedBindWarning(config.http.host, config.http.token);
  if (warning) {
    console.error(warning);
  }

  await new Promise<void>((resolve, reject) => {
    httpServer.once("error", reject);
    httpServer.listen(config.http.port, config.http.host, () => resolve());
  });

  const authNote = config.http.token ? ", bearer auth enabled" : "";
  console.error(
    `${SERVER_NAME} v${SERVER_VERSION} on http://${config.http.host}:${config.http.port}/mcp (writes ${config.allowWrite ? "ENABLED" : "disabled"}${authNote})`,
  );
  return httpServer;
}
