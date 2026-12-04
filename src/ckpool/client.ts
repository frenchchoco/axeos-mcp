import { readFile } from "node:fs/promises";
import { join } from "node:path";

export interface CkpoolPoolStats {
  runtime?: number;
  lastupdate?: number;
  Users?: number;
  Workers?: number;
  Idle?: number;
  Disconnected?: number;
  hashrate1m?: string;
  hashrate5m?: string;
  hashrate15m?: string;
  hashrate1hr?: string;
  hashrate6hr?: string;
  hashrate1d?: string;
  hashrate7d?: string;
  diff?: number;
  accepted?: number;
  rejected?: number;
  bestshare?: number;
  SPS1m?: number;
  SPS5m?: number;
  SPS15m?: number;
  SPS1h?: number;
}

export interface CkpoolWorkerStats {
  workername?: string;
  hashrate1m?: string;
  hashrate5m?: string;
  hashrate1hr?: string;
  hashrate1d?: string;
  hashrate7d?: string;
  lastshare?: number;
  shares?: number;
  bestshare?: number;
  bestever?: number;
}

export interface CkpoolUserStats extends CkpoolWorkerStats {
  workers?: number;
  authorised?: number;
  worker?: CkpoolWorkerStats[];
}

export interface CkpoolReadResult {
  source: string;
  pool?: CkpoolPoolStats;
  user?: CkpoolUserStats;
}

export class CkpoolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CkpoolError";
  }
}

/**
 * ckpool writes `pool.status` as three JSON objects, one per line
 * (runtime/users, hashrates, difficulty/shares). Merge them into one object.
 */
export function parsePoolStatus(text: string): CkpoolPoolStats {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) {
    throw new CkpoolError("pool.status is empty");
  }
  const merged: CkpoolPoolStats = {};
  for (const line of lines) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(line) as unknown;
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      throw new CkpoolError(`Invalid JSON line in pool.status: ${reason}`);
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      throw new CkpoolError("Each line of pool.status must be a JSON object");
    }
    Object.assign(merged, parsed);
  }
  return merged;
}

export function parseUserStats(text: string): CkpoolUserStats {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new CkpoolError(`Invalid user stats JSON: ${reason}`);
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new CkpoolError("User stats must be a JSON object");
  }
  return parsed as CkpoolUserStats;
}

function joinUrl(base: string, path: string): string {
  return `${base.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;
}

export interface CkpoolClientOptions {
  logDir?: string;
  url?: string;
  timeoutMs: number;
  fetchImpl?: typeof fetch;
  userAgent?: string;
}

export class CkpoolClient {
  private readonly logDir?: string;
  private readonly url?: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly userAgent: string;

  constructor(opts: CkpoolClientOptions) {
    this.logDir = opts.logDir;
    this.url = opts.url;
    this.timeoutMs = opts.timeoutMs;
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.userAgent = opts.userAgent ?? "axeos-mcp/0.1.0";
  }

  async readPool(): Promise<{ source: string; pool: CkpoolPoolStats }> {
    if (this.logDir) {
      const path = join(this.logDir, "pool", "pool.status");
      const text = await readFile(path, "utf8");
      return { source: path, pool: parsePoolStatus(text) };
    }
    if (this.url) {
      const source = joinUrl(this.url, "pool/pool.status");
      const text = await this.fetchText(source);
      return { source, pool: parsePoolStatus(text) };
    }
    throw new CkpoolError("No ckpool source configured. Set CKPOOL_LOG_DIR or CKPOOL_URL.");
  }

  async readUser(address: string): Promise<{ source: string; user: CkpoolUserStats }> {
    const user = address.trim();
    if (!user) {
      throw new CkpoolError("A payout address or worker user is required");
    }
    if (this.logDir) {
      const path = join(this.logDir, "users", user);
      const text = await readFile(path, "utf8");
      return { source: path, user: parseUserStats(text) };
    }
    if (this.url) {
      const source = joinUrl(this.url, `users/${encodeURIComponent(user)}`);
      const text = await this.fetchText(source);
      return { source, user: parseUserStats(text) };
    }
    throw new CkpoolError("No ckpool source configured. Set CKPOOL_LOG_DIR or CKPOOL_URL.");
  }

  private async fetchText(url: string): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        headers: { "User-Agent": this.userAgent, Accept: "application/json, text/plain" },
        signal: controller.signal,
      });
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        throw new CkpoolError(`Timed out after ${this.timeoutMs}ms fetching ${url}`);
      }
      const reason = err instanceof Error ? err.message : String(err);
      throw new CkpoolError(`Failed to fetch ${url}: ${reason}`);
    } finally {
      clearTimeout(timer);
    }
    const text = await response.text();
    if (!response.ok) {
      throw new CkpoolError(`HTTP ${response.status} fetching ${url}: ${text.slice(0, 240) || "(empty body)"}`);
    }
    return text;
  }
}
