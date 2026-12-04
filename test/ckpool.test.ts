import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parsePoolStatus } from "../src/ckpool/client.js";
import { getCkpoolStats } from "../src/tools/ckpool.js";
import { deps, fixture, fixtureJson, mockFetch } from "./helpers.js";

describe("parsePoolStatus", () => {
  it("merges the three ckpool JSON lines into one object", () => {
    const pool = parsePoolStatus(fixture("ckpool-pool.status"));
    expect(pool.Users).toBe(1);
    expect(pool.hashrate1m).toBe("3.49T");
    expect(pool.accepted).toBe(632592715);
    expect(pool.SPS1m).toBe(0.274);
  });

  it("rejects empty or invalid files", () => {
    expect(() => parsePoolStatus("")).toThrow(/empty/);
    expect(() => parsePoolStatus("not-json")).toThrow(/Invalid JSON/);
  });
});

describe("get_ckpool_stats", () => {
  it("reads pool.status and a user file from a log directory", async () => {
    const root = mkdtempSync(join(tmpdir(), "ckpool-logs-"));
    mkdirSync(join(root, "pool"), { recursive: true });
    mkdirSync(join(root, "users"), { recursive: true });
    writeFileSync(join(root, "pool", "pool.status"), fixture("ckpool-pool.status"));
    const user = "bc1qexampleaddress0000000000000000000000";
    writeFileSync(join(root, "users", user), fixture("ckpool-user.json"));

    const result = await getCkpoolStats(deps({ CKPOOL_LOG_DIR: root, CKPOOL_USER: user }));
    expect(result.pool?.hashrate1hr).toBe("4.01T");
    expect(result.user?.workers).toBe(1);
    expect(result.user?.worker?.[0]?.workername).toContain("gamma");
    expect(result.source).toContain(join(root, "pool", "pool.status"));
  });

  it("fetches pool and user stats over HTTP", async () => {
    const user = "bc1qexampleaddress0000000000000000000000";
    const fetchImpl = mockFetch([
      { path: "/pool/pool.status", text: fixture("ckpool-pool.status") },
      { path: `/users/${user}`, body: fixtureJson("ckpool-user.json") },
    ]);
    const result = await getCkpoolStats(
      {
        config: deps({ CKPOOL_URL: "https://solo.ckpool.org", CKPOOL_USER: user }).config,
        fetchImpl,
      },
      { user, includePool: true },
    );
    expect(result.pool?.Workers).toBe(1);
    expect(result.user?.hashrate1m).toBe("3.7T");
    expect(result.source).toContain("https://solo.ckpool.org/pool/pool.status");
  });
});
