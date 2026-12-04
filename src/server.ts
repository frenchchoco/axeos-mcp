import { randomUUID } from "node:crypto";
import { createServer as createHttpServer, type IncomingMessage, type ServerResponse } from "node:http";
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
  getMinerStatistics,
  getMinerStatus,
  listMiners,
  restartMiner,
  setMinerSettings,
  type RuntimeDeps,
} from "./tools/miners.js";
import { getCkpoolStats } from "./tools/ckpool.js";

export const SERVER_NAME = "axeos-mcp";
export const SERVER_VERSION = "0.1.1";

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

export async function startHttp(config: AppConfig): Promise<void> {
  const transports = new Map<string, StreamableHTTPServerTransport>();

  const httpServer = createHttpServer(async (req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
    if (url.pathname !== "/mcp") {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Not found. MCP is at POST/GET/DELETE /mcp" }));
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
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "Missing or unknown MCP session. Send an initialize request first." }));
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
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "Missing or unknown MCP session" }));
          return;
        }
        await transport.handleRequest(req, res);
        return;
      }

      res.writeHead(405, { "Content-Type": "application/json", Allow: "GET, POST, DELETE" });
      res.end(JSON.stringify({ error: "Method not allowed" }));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (!res.headersSent) {
        res.writeHead(500, { "Content-Type": "application/json" });
      }
      res.end(JSON.stringify({ error: message }));
    }
  });

  await new Promise<void>((resolve, reject) => {
    httpServer.once("error", reject);
    httpServer.listen(config.http.port, config.http.host, () => resolve());
  });

  console.error(
    `${SERVER_NAME} v${SERVER_VERSION} on http://${config.http.host}:${config.http.port}/mcp (writes ${config.allowWrite ? "ENABLED" : "disabled"})`,
  );
}
