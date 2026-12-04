import { describe, expect, it } from "vitest";
import { WRITE_DISABLED_MESSAGE } from "../src/safety.js";
import {
  getFleetSummary,
  getMinerAsic,
  getMinerSettings,
  getMinerStatistics,
  getMinerStatus,
  listMiners,
  restartMiner,
  setMinerSettings,
} from "../src/tools/miners.js";
import {
  AXEOS_ASIC,
  AXEOS_INFO,
  AXEOS_STATS,
  NERD_DASHBOARD,
  NERD_IDENTIFY,
  NERD_INFO,
  NERD_SETTINGS,
  deps,
} from "./helpers.js";

const fleetEnv = {
  MINERS: "gamma@192.168.1.50,nerdqaxe@192.168.1.51",
};

describe("list_miners", () => {
  it("lists configured miners without touching the network", () => {
    const result = listMiners(deps(fleetEnv, []));
    expect(result.count).toBe(2);
    expect(result.writeEnabled).toBe(false);
    expect(result.miners.map((m) => m.name)).toEqual(["gamma", "nerdqaxe"]);
    expect(result.miners[0].baseUrl).toBe("http://192.168.1.50");
  });
});

describe("get_miner_status and fleet summary", () => {
  const routes = [
    { path: "/api/system/info", body: AXEOS_INFO },
    { path: "/api/v2/identify", status: 404, body: { error: "nope" } },
  ];

  it("returns normalized status for a named miner", async () => {
    const status = await getMinerStatus(deps({ MINERS: "gamma@192.168.1.50" }, routes), "gamma");
    expect(status.online).toBe(true);
    expect(status.hashrateGhs).toBe(1205.4);
    expect(status.efficiencyJth).toBe(15.26);
    expect(status.vrTempC).toBe(46.1);
  });

  it("summarizes a mixed fleet and isolates offline devices", async () => {
    const fetchImpl = async (input: RequestInfo | URL) => {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
      if (url.hostname === "192.168.1.50" && url.pathname === "/api/system/info") {
        return new Response(JSON.stringify(AXEOS_INFO), { status: 200 });
      }
      if (url.pathname === "/api/v2/identify" && url.hostname === "192.168.1.50") {
        return new Response("not found", { status: 404 });
      }
      return new Response("down", { status: 500 });
    };

    const summary = await getFleetSummary({
      config: deps(fleetEnv).config,
      fetchImpl: fetchImpl as typeof fetch,
    });

    expect(summary.miners).toBe(2);
    expect(summary.online).toBe(1);
    expect(summary.offline).toBe(1);
    expect(summary.totalHashrateGhs).toBe(1205.4);
    expect(summary.totalPowerW).toBe(18.4);
    expect(summary.hottestMiner).toBe("gamma");
    expect(summary.statuses[1]?.online).toBe(false);
  });
});

describe("get_miner_settings", () => {
  it("reads live AxeOS settings from GET /api/system/info without writing", async () => {
    const calls: string[] = [];
    const fetchImpl = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
      const method = (init?.method ?? "GET").toUpperCase();
      calls.push(`${method} ${url.pathname}`);
      if (url.pathname === "/api/v2/identify") return new Response("no", { status: 404 });
      if (url.pathname === "/api/system/info" && method === "GET") {
        return new Response(JSON.stringify(AXEOS_INFO), { status: 200 });
      }
      return new Response("unmocked", { status: 404 });
    };
    const runtime = {
      config: deps({}).config,
      fetchImpl: fetchImpl as typeof fetch,
    };

    const settings = await getMinerSettings(runtime, "192.168.1.50");
    expect(runtime.config.allowWrite).toBe(false);
    expect(settings.name).toBe("192.168.1.50");
    expect(settings.host).toBe("192.168.1.50");
    expect(settings.online).toBe(true);
    expect(settings.family).toBe("axeos");
    expect(settings.source).toBe("/api/system/info");
    expect(settings.frequencyMhz).toBe(525);
    expect(settings.coreVoltageMv).toBe(1150);
    expect(settings.fanspeedPercent).toBe(72);
    expect(settings.autofanspeed).toBe(true);
    expect(settings.overheatMode).toBe(0);
    expect(settings.invertScreen).toBe(false);
    expect(calls).toEqual(["GET /api/system/info", "GET /api/v2/identify"]);
  });

  it("reads NerdQAxe++ settings from the same info endpoint", async () => {
    const settings = await getMinerSettings(
      deps(
        { MINERS: "nerdqaxe@192.168.1.51" },
        [
          { path: "/api/system/info", body: NERD_INFO },
          { path: "/api/v2/identify", body: NERD_IDENTIFY },
        ],
      ),
      "nerdqaxe",
    );
    expect(settings.family).toBe("nerdqaxe");
    expect(settings.asicModel).toBe("BM1370");
    expect(settings.flipScreen).toBe(true);
    expect(settings.coreVoltageActualMv).toBe(1150);
    expect(settings.temptargetC).toBe(55);
  });

  it("surfaces HTTP failures from /api/system/info", async () => {
    const runtime = deps(
      { MINERS: "gamma@192.168.1.50" },
      [{ path: "/api/system/info", status: 500, body: { error: "boom" } }],
    );
    await expect(getMinerSettings(runtime, "gamma")).rejects.toThrow(/HTTP 500/);
  });
});

describe("asic and statistics", () => {
  it("reads official AxeOS asic options and statistics", async () => {
    const runtime = deps(
      { MINERS: "gamma@192.168.1.50" },
      [
        { path: "/api/v2/identify", status: 404, body: {} },
        { path: "/api/system/asic", body: AXEOS_ASIC },
        { path: "/api/system/statistics", body: AXEOS_STATS },
      ],
    );
    const asic = await getMinerAsic(runtime, "gamma");
    expect(asic.source).toBe("asic");
    expect(asic.frequencyOptions).toContain(525);

    const stats = await getMinerStatistics(runtime, { miner: "gamma", columns: ["hashrate", "asicTemp", "power"] });
    expect(stats.source).toBe("/api/system/statistics");
    expect(stats.statistics).toEqual(AXEOS_STATS);
  });

  it("falls back to NerdQAxe++ v2 dashboard for history", async () => {
    const runtime = deps(
      { MINERS: "nerdqaxe@192.168.1.51" },
      [
        { path: "/api/v2/identify", body: NERD_IDENTIFY },
        { path: "/api/system/statistics", status: 404, body: {} },
        { path: "/api/v2/dashboard", body: NERD_DASHBOARD },
      ],
    );
    const stats = await getMinerStatistics(runtime, { miner: "nerdqaxe", limit: 100 });
    expect(stats.source).toBe("/api/v2/dashboard");
    expect(stats.dashboard).toEqual(NERD_DASHBOARD);
  });

  it("reads NerdQAxe++ option lists from /api/v2/settings", async () => {
    const asic = await getMinerAsic(
      deps(
        { MINERS: "nerdqaxe@192.168.1.51" },
        [
          { path: "/api/v2/identify", body: NERD_IDENTIFY },
          { path: "/api/system/asic", status: 404, body: {} },
          { path: "/api/v2/settings", body: NERD_SETTINGS },
        ],
      ),
      "nerdqaxe",
    );
    expect(asic.family).toBe("nerdqaxe");
    expect(asic.source).toBe("v2-settings");
    expect(asic.voltageOptions).toContain(1150);
  });
});

describe("write tools", () => {
  it("refuses set and restart when the write flag is off", async () => {
    const runtime = deps({ MINERS: "gamma@192.168.1.50" }, []);
    await expect(setMinerSettings(runtime, { miner: "gamma", frequency: 525 })).rejects.toThrow(
      WRITE_DISABLED_MESSAGE,
    );
    await expect(restartMiner(runtime, "gamma")).rejects.toThrow(WRITE_DISABLED_MESSAGE);
  });

  it("PATCHes official AxeOS settings and restarts when enabled", async () => {
    const patches: Array<{ path: string; body: unknown }> = [];
    const fetchImpl = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
      if (url.pathname === "/api/v2/identify") return new Response("no", { status: 404 });
      if (url.pathname === "/api/system/asic") return new Response(JSON.stringify(AXEOS_ASIC), { status: 200 });
      if (url.pathname === "/api/system" && init?.method === "PATCH") {
        patches.push({ path: url.pathname, body: JSON.parse(String(init.body)) });
        return new Response(JSON.stringify({ status: "success" }), { status: 200 });
      }
      if (url.pathname === "/api/system/restart" && init?.method === "POST") {
        return new Response(JSON.stringify({ message: "Restarting" }), { status: 200 });
      }
      return new Response("unmocked", { status: 404 });
    };
    const runtime = {
      config: deps({ MINERS: "gamma@192.168.1.50", AXEOS_MCP_ALLOW_WRITE: "1" }).config,
      fetchImpl: fetchImpl as typeof fetch,
    };

    const applied = await setMinerSettings(runtime, { miner: "gamma", frequency: 525, fanspeed: 80 });
    expect(applied.endpoint).toBe("PATCH /api/system");
    expect(patches[0]?.body).toMatchObject({ frequency: 525, manualFanSpeed: 80, autofanspeed: 0 });

    const restarted = await restartMiner(runtime, "gamma");
    expect(restarted.endpoint).toBe("POST /api/system/restart");
  });

  it("PATCHes NerdQAxe++ v2 settings", async () => {
    const patches: unknown[] = [];
    const fetchImpl = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
      if (url.pathname === "/api/v2/identify") return new Response(JSON.stringify(NERD_IDENTIFY), { status: 200 });
      if (url.pathname === "/api/v2/settings" && init?.method === "PATCH") {
        patches.push(JSON.parse(String(init.body)));
        return new Response("", { status: 200 });
      }
      if (url.pathname === "/api/v2/settings") return new Response(JSON.stringify(NERD_SETTINGS), { status: 200 });
      if (url.pathname === "/api/system/info") return new Response(JSON.stringify(NERD_INFO), { status: 200 });
      return new Response("unmocked", { status: 404 });
    };
    const runtime = {
      config: deps({ MINERS: "nerdqaxe@192.168.1.51", AXEOS_MCP_ALLOW_WRITE: "1" }).config,
      fetchImpl: fetchImpl as typeof fetch,
    };
    const applied = await setMinerSettings(runtime, { miner: "nerdqaxe", coreVoltage: 1150 });
    expect(applied.endpoint).toBe("PATCH /api/v2/settings");
    expect(patches[0]).toEqual({ coreVoltage: 1150 });
  });
});
