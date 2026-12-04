import { readFileSync } from "node:fs";
import { DEFAULT_BOUNDS, type AppConfig, type CkpoolConfig, type MinerTarget, type SafetyBounds } from "./types.js";

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

const DEFAULT_TIMEOUT_MS = 8000;

function envFlag(value: string | undefined): boolean {
  if (!value) return false;
  const v = value.trim().toLowerCase();
  return v === "1" || v === "true" || v === "yes" || v === "on";
}

function envNumber(value: string | undefined, fallback: number): number {
  if (value === undefined || value === "") return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) {
    throw new ConfigError(`Invalid number: ${value}`);
  }
  return n;
}

/**
 * Parse a single miner locator.
 * Accepted forms: name@host, name@host:port, name@http://host:port, host, http://host:port
 */
export function parseMinerLocator(raw: string): MinerTarget {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new ConfigError("Empty miner locator");
  }

  let name: string | undefined;
  let rest = trimmed;
  const at = trimmed.indexOf("@");
  if (at > 0) {
    name = trimmed.slice(0, at).trim();
    rest = trimmed.slice(at + 1).trim();
  }

  let protocol: "http" | "https" = "http";
  let hostPort = rest;
  const proto = rest.match(/^(https?):\/\/(.+)$/i);
  if (proto) {
    protocol = proto[1].toLowerCase() as "http" | "https";
    hostPort = proto[2];
  }

  // Strip trailing path if someone pasted a URL
  hostPort = hostPort.replace(/\/+$/, "");
  if (hostPort.includes("/")) {
    throw new ConfigError(`Miner locator must be a host (optionally with port), not a path: ${raw}`);
  }

  let host = hostPort;
  let port = protocol === "https" ? 443 : 80;
  const ipv6 = hostPort.match(/^\[([^\]]+)\](?::(\d+))?$/);
  if (ipv6) {
    host = ipv6[1];
    if (ipv6[2]) port = Number(ipv6[2]);
  } else if (hostPort.includes(":")) {
    const last = hostPort.lastIndexOf(":");
    const maybePort = hostPort.slice(last + 1);
    if (/^\d+$/.test(maybePort)) {
      host = hostPort.slice(0, last);
      port = Number(maybePort);
    }
  }

  if (!host) {
    throw new ConfigError(`Miner locator is missing a host: ${raw}`);
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new ConfigError(`Invalid port in miner locator: ${raw}`);
  }

  const defaultPort = protocol === "https" ? 443 : 80;
  const origin =
    port === defaultPort ? `${protocol}://${host}` : `${protocol}://${host}:${port}`;

  return {
    name: name || host,
    host,
    port,
    protocol,
    baseUrl: origin,
  };
}

export function parseMinersEnv(value: string | undefined): MinerTarget[] {
  if (!value || !value.trim()) return [];
  return value
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map(parseMinerLocator);
}

interface FileConfig {
  miners?: Array<{
    name?: string;
    host: string;
    port?: number;
    protocol?: "http" | "https";
  }>;
  ckpool?: CkpoolConfig;
}

export function loadConfigFile(path: string): { miners: MinerTarget[]; ckpool: CkpoolConfig } {
  let parsed: FileConfig;
  try {
    parsed = JSON.parse(readFileSync(path, "utf8")) as FileConfig;
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new ConfigError(`Failed to read config file ${path}: ${reason}`);
  }

  const miners = (parsed.miners ?? []).map((m) => {
    const protocol = m.protocol ?? "http";
    const port = m.port ?? (protocol === "https" ? 443 : 80);
    const locator = `${m.name ? `${m.name}@` : ""}${protocol}://${m.host}:${port}`;
    return parseMinerLocator(locator);
  });

  return { miners, ckpool: parsed.ckpool ?? {} };
}

function mergeMiners(primary: MinerTarget[], secondary: MinerTarget[]): MinerTarget[] {
  const byName = new Map<string, MinerTarget>();
  for (const miner of [...secondary, ...primary]) {
    byName.set(miner.name, miner);
  }
  return [...byName.values()];
}

function boundsFromEnv(env: NodeJS.Dict<string>, base: SafetyBounds): SafetyBounds {
  return {
    frequencyMhz: {
      min: envNumber(env.AXEOS_MCP_MIN_FREQUENCY, base.frequencyMhz.min),
      max: envNumber(env.AXEOS_MCP_MAX_FREQUENCY, base.frequencyMhz.max),
    },
    coreVoltageMv: {
      min: envNumber(env.AXEOS_MCP_MIN_CORE_VOLTAGE, base.coreVoltageMv.min),
      max: envNumber(env.AXEOS_MCP_MAX_CORE_VOLTAGE, base.coreVoltageMv.max),
    },
    fanspeedPercent: {
      min: envNumber(env.AXEOS_MCP_MIN_FANSPEED, base.fanspeedPercent.min),
      max: envNumber(env.AXEOS_MCP_MAX_FANSPEED, base.fanspeedPercent.max),
    },
    temptargetC: {
      min: envNumber(env.AXEOS_MCP_MIN_TEMPTARGET, base.temptargetC.min),
      max: envNumber(env.AXEOS_MCP_MAX_TEMPTARGET, base.temptargetC.max),
    },
  };
}

export function loadConfig(env: NodeJS.Dict<string> = process.env): AppConfig {
  let fileMiners: MinerTarget[] = [];
  let fileCkpool: CkpoolConfig = {};
  if (env.AXEOS_MCP_CONFIG) {
    const loaded = loadConfigFile(env.AXEOS_MCP_CONFIG);
    fileMiners = loaded.miners;
    fileCkpool = loaded.ckpool;
  }

  const envMiners = parseMinersEnv(env.MINERS);
  const miners = mergeMiners(envMiners, fileMiners);

  const ckpool: CkpoolConfig = {
    logDir: env.CKPOOL_LOG_DIR ?? fileCkpool.logDir,
    url: env.CKPOOL_URL ?? fileCkpool.url,
    user: env.CKPOOL_USER ?? fileCkpool.user,
  };

  return {
    miners,
    ckpool,
    timeoutMs: envNumber(env.AXEOS_MCP_TIMEOUT_MS, DEFAULT_TIMEOUT_MS),
    allowWrite: envFlag(env.AXEOS_MCP_ALLOW_WRITE),
    allowOverclock: envFlag(env.AXEOS_MCP_ALLOW_OVERCLOCK),
    totp: env.AXEOS_MCP_TOTP || undefined,
    otpSession: env.AXEOS_MCP_OTP_SESSION || undefined,
    http: {
      enabled: envFlag(env.AXEOS_MCP_HTTP),
      host: env.AXEOS_MCP_HTTP_HOST?.trim() || "127.0.0.1",
      port: envNumber(env.AXEOS_MCP_HTTP_PORT, 8765),
      token: env.AXEOS_MCP_HTTP_TOKEN?.trim() || undefined,
    },
    bounds: boundsFromEnv(env, DEFAULT_BOUNDS),
  };
}

export function resolveMiner(config: AppConfig, miner?: string): MinerTarget {
  if (!miner || miner.trim() === "") {
    if (config.miners.length === 1) return config.miners[0];
    if (config.miners.length === 0) {
      throw new ConfigError(
        "No miners configured. Set MINERS=name@192.168.1.50 or AXEOS_MCP_CONFIG, or pass miner explicitly.",
      );
    }
    throw new ConfigError(
      `Multiple miners are configured; pass miner as one of: ${config.miners.map((m) => m.name).join(", ")}`,
    );
  }

  const key = miner.trim();
  const byName = config.miners.find((m) => m.name === key);
  if (byName) return byName;

  // Allow an ad-hoc locator so a single unlisted device can be queried.
  if (key.includes("@") || key.includes("://") || key.includes(".") || key.includes(":")) {
    return parseMinerLocator(key.includes("@") || key.includes("://") ? key : key);
  }

  throw new ConfigError(`Unknown miner "${key}". Known miners: ${config.miners.map((m) => m.name).join(", ") || "(none)"}`);
}
