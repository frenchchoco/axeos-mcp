import { AxeosClient, AxeosHttpError } from "../axeos/client.js";
import { detectFamily, isRecord, normalizeAsic, normalizeSettings, normalizeStatus, summarizeFleet } from "../axeos/normalize.js";
import { resolveMiner, type ConfigError } from "../config.js";
import { assertWriteEnabled, toAxeosPatch, toNerdQAxeV2Patch, validateSettings, type SettingChange } from "../safety.js";
import type { AppConfig, AsicEnvelope, FirmwareFamily, MinerSettings, MinerStatus, MinerTarget } from "../types.js";

export interface RuntimeDeps {
  config: AppConfig;
  fetchImpl?: typeof fetch;
  now?: () => number;
}

function clientFor(deps: RuntimeDeps, target: MinerTarget): AxeosClient {
  return new AxeosClient({
    target,
    timeoutMs: deps.config.timeoutMs,
    totp: deps.config.totp,
    otpSession: deps.config.otpSession,
    fetchImpl: deps.fetchImpl,
  });
}

async function detect(client: AxeosClient, info?: unknown): Promise<FirmwareFamily> {
  const probed = await client.probeFamily().catch(() => "unknown" as const);
  if (isRecord(info)) return detectFamily(info, probed);
  return probed;
}

async function readEnvelope(client: AxeosClient, family: FirmwareFamily): Promise<AsicEnvelope> {
  if (family !== "nerdqaxe") {
    try {
      return normalizeAsic(await client.getAsic(), "asic");
    } catch (err) {
      if (!(err instanceof AxeosHttpError) || (err.status !== 404 && err.status !== 405)) {
        // Fall through to v2 settings for forks that lack /api/system/asic
        if (family === "axeos") throw err;
      }
    }
  }
  try {
    return normalizeAsic(await client.getV2Settings(), "v2-settings");
  } catch (err) {
    if (err instanceof AxeosHttpError && (err.status === 404 || err.status === 405)) {
      return { source: "none" };
    }
    throw err;
  }
}

async function safeStatus(deps: RuntimeDeps, target: MinerTarget): Promise<MinerStatus> {
  try {
    const client = clientFor(deps, target);
    const info = await client.getInfo();
    const family = await detect(client, info);
    return normalizeStatus(target, info, family);
  } catch (err) {
    return {
      name: target.name,
      host: target.host,
      family: "unknown",
      online: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function listMiners(deps: RuntimeDeps) {
  return {
    count: deps.config.miners.length,
    writeEnabled: deps.config.allowWrite,
    miners: deps.config.miners.map((m) => ({
      name: m.name,
      host: m.host,
      port: m.port,
      baseUrl: m.baseUrl,
    })),
  };
}

export async function getMinerStatus(deps: RuntimeDeps, miner?: string): Promise<MinerStatus> {
  const target = resolveMiner(deps.config, miner);
  const client = clientFor(deps, target);
  const info = await client.getInfo();
  const family = await detect(client, info);
  return normalizeStatus(target, info, family);
}

export async function getMinerSettings(deps: RuntimeDeps, miner?: string): Promise<MinerSettings> {
  const target = resolveMiner(deps.config, miner);
  const client = clientFor(deps, target);
  const info = await client.getInfo();
  const family = await detect(client, info);
  return normalizeSettings(target, info, family);
}

export async function getFleetSummary(deps: RuntimeDeps) {
  if (deps.config.miners.length === 0) {
    return {
      miners: 0,
      online: 0,
      offline: 0,
      totalHashrateGhs: 0,
      totalPowerW: 0,
      averageEfficiencyJth: null,
      hottestTempC: null,
      hottestMiner: null,
      statuses: [],
      note: "No miners configured. Set MINERS or AXEOS_MCP_CONFIG.",
    };
  }
  const statuses = await Promise.all(deps.config.miners.map((m) => safeStatus(deps, m)));
  return summarizeFleet(statuses);
}

export async function getMinerAsic(deps: RuntimeDeps, miner?: string) {
  const target = resolveMiner(deps.config, miner);
  const client = clientFor(deps, target);
  const family = await detect(client);
  const envelope = await readEnvelope(client, family);
  return { name: target.name, host: target.host, family, ...envelope };
}

const DEFAULT_STAT_COLUMNS = [
  "hashrate",
  "hashrate_1m",
  "asicTemp",
  "vrTemp",
  "power",
  "voltage",
  "fanSpeed",
  "fanRpm",
];

export async function getMinerStatistics(
  deps: RuntimeDeps,
  args: { miner?: string; columns?: string[]; limit?: number },
) {
  const target = resolveMiner(deps.config, args.miner);
  const client = clientFor(deps, target);
  const family = await detect(client);

  if (family !== "nerdqaxe") {
    try {
      const statistics = await client.getStatistics(args.columns ?? DEFAULT_STAT_COLUMNS);
      return {
        name: target.name,
        host: target.host,
        family,
        source: "/api/system/statistics",
        statistics,
        note: "Statistics require data logging (statsFrequency > 0) on official AxeOS.",
      };
    } catch (err) {
      if (!(err instanceof AxeosHttpError) || (err.status !== 404 && err.status !== 405)) {
        if (family === "axeos") throw err;
      }
    }
  }

  const now = deps.now?.() ?? Date.now();
  const query: Record<string, string | number> = { cur: now };
  if (args.limit) query.limit = args.limit;
  // Presence of `ts` enables history on NerdQAxe /api/v2/dashboard and /api/system/info
  query.ts = now - 60 * 60 * 1000;

  try {
    const dashboard = await client.getDashboard(query);
    return {
      name: target.name,
      host: target.host,
      family,
      source: "/api/v2/dashboard",
      dashboard,
    };
  } catch (err) {
    if (!(err instanceof AxeosHttpError) || (err.status !== 404 && err.status !== 405)) {
      throw err;
    }
  }

  const info = await client.getInfo(query);
  return {
    name: target.name,
    host: target.host,
    family,
    source: "/api/system/info?ts&cur",
    info,
    note: "This firmware has no /api/system/statistics; history was requested via the NerdQAxe-compatible ts/cur query parameters.",
  };
}

export async function setMinerSettings(
  deps: RuntimeDeps,
  args: SettingChange & { miner?: string },
) {
  assertWriteEnabled(deps.config.allowWrite);
  const target = resolveMiner(deps.config, args.miner);
  const client = clientFor(deps, target);
  const family = await detect(client);
  let envelope: AsicEnvelope = { source: "none" };
  try {
    envelope = await readEnvelope(client, family);
  } catch {
    // Bounds still apply even if the option list cannot be loaded.
  }
  const change = validateSettings(args, deps.config.bounds, envelope, deps.config.allowOverclock);

  if (family === "nerdqaxe") {
    const body = toNerdQAxeV2Patch(change);
    const result = await client.patchV2Settings(body);
    return {
      name: target.name,
      host: target.host,
      family,
      endpoint: "PATCH /api/v2/settings",
      applied: body,
      result,
    };
  }

  const body = toAxeosPatch(change);
  const result = await client.patchSystem(body);
  return {
    name: target.name,
    host: target.host,
    family,
    endpoint: "PATCH /api/system",
    applied: body,
    result,
  };
}

export async function restartMiner(deps: RuntimeDeps, miner?: string) {
  assertWriteEnabled(deps.config.allowWrite);
  const target = resolveMiner(deps.config, miner);
  const client = clientFor(deps, target);
  const result = await client.restart();
  return {
    name: target.name,
    host: target.host,
    endpoint: "POST /api/system/restart",
    result,
  };
}

export function formatToolError(err: unknown): string {
  if (err && typeof err === "object" && "name" in err && (err as { name: string }).name === "ConfigError") {
    return (err as ConfigError).message;
  }
  if (err instanceof Error) return err.message;
  return String(err);
}
