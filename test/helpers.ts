import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig } from "../src/config.js";
import type { RuntimeDeps } from "../src/tools/miners.js";

const fixturesDir = join(dirname(fileURLToPath(import.meta.url)), "fixtures");

export function fixture(name: string): string {
  return readFileSync(join(fixturesDir, name), "utf8");
}

export function fixtureJson(name: string): unknown {
  return JSON.parse(fixture(name));
}

export interface MockRoute {
  method?: string;
  path: string;
  status?: number;
  body?: unknown;
  text?: string;
}

export function mockFetch(routes: MockRoute[]): typeof fetch {
  const impl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    const method = (init?.method ?? "GET").toUpperCase();
    const route = routes.find((r) => {
      const pathOk = url.pathname === r.path || url.pathname + url.search === r.path;
      return pathOk && (r.method ?? "GET").toUpperCase() === method;
    });
    if (!route) {
      return new Response(JSON.stringify({ error: `unmocked ${method} ${url.pathname}` }), { status: 404 });
    }
    if (route.text !== undefined) {
      return new Response(route.text, { status: route.status ?? 200 });
    }
    if (route.body === undefined) {
      return new Response("", { status: route.status ?? 200 });
    }
    return new Response(JSON.stringify(route.body), {
      status: route.status ?? 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;
  return impl;
}

export function deps(env: Record<string, string>, routes: MockRoute[] = []): RuntimeDeps {
  return {
    config: loadConfig(env),
    fetchImpl: mockFetch(routes),
  };
}

export const AXEOS_INFO = fixtureJson("axeos-info.json");
export const AXEOS_ASIC = fixtureJson("axeos-asic.json");
export const AXEOS_STATS = fixtureJson("axeos-statistics.json");
export const NERD_INFO = fixtureJson("nerdqaxe-info.json");
export const NERD_IDENTIFY = fixtureJson("nerdqaxe-identify.json");
export const NERD_SETTINGS = fixtureJson("nerdqaxe-settings.json");
export const NERD_DASHBOARD = fixtureJson("nerdqaxe-dashboard.json");
