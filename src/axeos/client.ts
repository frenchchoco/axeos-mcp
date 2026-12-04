import type { FirmwareFamily, MinerTarget } from "../types.js";

export class AxeosHttpError extends Error {
  readonly status: number;
  readonly path: string;
  readonly body: string;

  constructor(status: number, path: string, body: string) {
    super(`AxeOS HTTP ${status} for ${path}: ${body.slice(0, 240) || "(empty body)"}`);
    this.name = "AxeosHttpError";
    this.status = status;
    this.path = path;
    this.body = body;
  }
}

export interface AxeosClientOptions {
  target: MinerTarget;
  timeoutMs: number;
  totp?: string;
  otpSession?: string;
  fetchImpl?: typeof fetch;
  userAgent?: string;
}

export class AxeosClient {
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly target: MinerTarget;
  private readonly totp?: string;
  private readonly otpSession?: string;
  private readonly userAgent: string;

  constructor(opts: AxeosClientOptions) {
    this.target = opts.target;
    this.timeoutMs = opts.timeoutMs;
    this.totp = opts.totp;
    this.otpSession = opts.otpSession;
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.userAgent = opts.userAgent ?? "axeos-mcp/0.1.1";
  }

  get baseUrl(): string {
    return this.target.baseUrl;
  }

  get name(): string {
    return this.target.name;
  }

  async getInfo(query?: Record<string, string | number>): Promise<unknown> {
    return this.request("GET", "/api/system/info", undefined, query);
  }

  async getAsic(): Promise<unknown> {
    return this.request("GET", "/api/system/asic");
  }

  async getStatistics(columns?: string[]): Promise<unknown> {
    const query = columns && columns.length > 0 ? { columns: columns.join(",") } : undefined;
    return this.request("GET", "/api/system/statistics", undefined, query);
  }

  async getDashboard(query?: Record<string, string | number>): Promise<unknown> {
    return this.request("GET", "/api/v2/dashboard", undefined, query);
  }

  async getV2Settings(): Promise<unknown> {
    return this.request("GET", "/api/v2/settings");
  }

  async identifyV2(): Promise<unknown | null> {
    try {
      return await this.request("GET", "/api/v2/identify");
    } catch (err) {
      if (err instanceof AxeosHttpError && (err.status === 404 || err.status === 405)) {
        return null;
      }
      throw err;
    }
  }

  async patchSystem(body: Record<string, unknown>): Promise<unknown> {
    return this.request("PATCH", "/api/system", body);
  }

  async patchV2Settings(body: Record<string, unknown>): Promise<unknown> {
    return this.request("PATCH", "/api/v2/settings", body);
  }

  async restart(): Promise<unknown> {
    return this.request("POST", "/api/system/restart", {});
  }

  async probeFamily(): Promise<FirmwareFamily> {
    const identified = await this.identifyV2().catch((err: unknown) => {
      if (err instanceof AxeosHttpError && (err.status === 401 || err.status === 403)) {
        return { otp: true, deviceModel: undefined };
      }
      if (err instanceof AxeosHttpError) return null;
      throw err;
    });
    if (identified && typeof identified === "object") {
      return "nerdqaxe";
    }
    return "unknown";
  }

  private async request(
    method: string,
    path: string,
    body?: Record<string, unknown>,
    query?: Record<string, string | number>,
  ): Promise<unknown> {
    const url = new URL(path, `${this.target.baseUrl}/`);
    if (query) {
      for (const [key, value] of Object.entries(query)) {
        url.searchParams.set(key, String(value));
      }
    }

    const headers: Record<string, string> = {
      Accept: "application/json, text/plain;q=0.8, */*;q=0.1",
      "User-Agent": this.userAgent,
    };
    if (body) {
      headers["Content-Type"] = "application/json";
    }
    if (this.totp) {
      headers["X-TOTP"] = this.totp;
    }
    if (this.otpSession) {
      headers["X-OTP-Session"] = this.otpSession;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        throw new Error(`Timed out after ${this.timeoutMs}ms calling ${method} ${url.origin}${path}`);
      }
      const reason = err instanceof Error ? err.message : String(err);
      throw new Error(`Failed to reach miner ${this.target.name} at ${this.target.baseUrl}${path}: ${reason}`);
    } finally {
      clearTimeout(timer);
    }

    const text = await response.text();
    if (!response.ok) {
      throw new AxeosHttpError(response.status, path, text);
    }
    if (!text) return { ok: true };
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return { message: text };
    }
  }
}
