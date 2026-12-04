import { type AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { loadConfig } from "../src/config.js";
import {
  SERVER_VERSION,
  bearerMatches,
  createMcpHttpServer,
  isLoopbackHost,
  unauthorizedBindWarning,
} from "../src/server.js";

async function listen(env: Record<string, string>): Promise<{ server: Server; base: string }> {
  const config = loadConfig({ MINERS: "gamma@192.168.1.50", ...env });
  const server = createMcpHttpServer(config);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const addr = server.address() as AddressInfo;
  return { server, base: `http://127.0.0.1:${addr.port}` };
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
}

describe("isLoopbackHost", () => {
  it("treats localhost and 127/8 as loopback", () => {
    expect(isLoopbackHost("127.0.0.1")).toBe(true);
    expect(isLoopbackHost("localhost")).toBe(true);
    expect(isLoopbackHost("::1")).toBe(true);
    expect(isLoopbackHost("127.0.0.2")).toBe(true);
  });

  it("treats wildcard and LAN binds as non-loopback", () => {
    expect(isLoopbackHost("0.0.0.0")).toBe(false);
    expect(isLoopbackHost("::")).toBe(false);
    expect(isLoopbackHost("192.168.1.10")).toBe(false);
  });
});

describe("unauthorizedBindWarning", () => {
  it("warns only when binding off-loopback without a token", () => {
    expect(unauthorizedBindWarning("0.0.0.0", undefined)).toMatch(/AXEOS_MCP_HTTP_TOKEN/);
    expect(unauthorizedBindWarning("0.0.0.0", "secret")).toBeUndefined();
    expect(unauthorizedBindWarning("127.0.0.1", undefined)).toBeUndefined();
  });
});

describe("bearerMatches", () => {
  it("accepts a case-insensitive Bearer token", () => {
    expect(bearerMatches("Bearer s3cret", "s3cret")).toBe(true);
    expect(bearerMatches("bearer s3cret", "s3cret")).toBe(true);
    expect(bearerMatches("Bearer wrong", "s3cret")).toBe(false);
    expect(bearerMatches("Bearer no", "s3cret")).toBe(false);
    expect(bearerMatches(undefined, "s3cret")).toBe(false);
    expect(bearerMatches("Basic s3cret", "s3cret")).toBe(false);
  });
});

describe("loadConfig HTTP token", () => {
  it("treats a missing or blank token as unset", () => {
    expect(loadConfig({}).http.token).toBeUndefined();
    expect(loadConfig({ AXEOS_MCP_HTTP_TOKEN: "  " }).http.token).toBeUndefined();
    expect(loadConfig({ AXEOS_MCP_HTTP_TOKEN: "  abc  " }).http.token).toBe("abc");
  });
});

describe("HTTP /health and /mcp auth", () => {
  const servers: Server[] = [];

  afterEach(async () => {
    while (servers.length > 0) {
      const server = servers.pop();
      if (server) await closeServer(server);
    }
  });

  it("serves GET /health without auth, including when a token is configured", async () => {
    const { server, base } = await listen({ AXEOS_MCP_HTTP_TOKEN: "s3cret" });
    servers.push(server);

    const res = await fetch(`${base}/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", version: SERVER_VERSION });
  });

  it("leaves /mcp unauthenticated when no token is set", async () => {
    const { server, base } = await listen({});
    servers.push(server);

    const res = await fetch(`${base}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toMatch(/session/i);
  });

  it("rejects /mcp without a Bearer token when one is configured", async () => {
    const { server, base } = await listen({ AXEOS_MCP_HTTP_TOKEN: "s3cret" });
    servers.push(server);

    const missing = await fetch(`${base}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    expect(missing.status).toBe(401);
    expect(missing.headers.get("www-authenticate")).toMatch(/Bearer/i);

    const wrong = await fetch(`${base}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer wrong" },
      body: "{}",
    });
    expect(wrong.status).toBe(401);
  });

  it("accepts /mcp when the configured Bearer token is presented", async () => {
    const { server, base } = await listen({ AXEOS_MCP_HTTP_TOKEN: "s3cret" });
    servers.push(server);

    const res = await fetch(`${base}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer s3cret" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toMatch(/session/i);
  });

  it("returns 404 for unknown paths", async () => {
    const { server, base } = await listen({});
    servers.push(server);
    const res = await fetch(`${base}/nope`);
    expect(res.status).toBe(404);
  });
});

describe("version source", () => {
  it("keeps SERVER_VERSION in sync with package.json and server.json", async () => {
    const { readFileSync } = await import("node:fs");
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
    const reg = JSON.parse(readFileSync(new URL("../server.json", import.meta.url), "utf8")) as {
      version: string;
      packages: { version: string }[];
    };
    expect(SERVER_VERSION).toBe(pkg.version);
    expect(reg.version).toBe(pkg.version);
    expect(reg.packages[0].version).toBe(pkg.version);
  });
});
