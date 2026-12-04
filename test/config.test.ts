import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadConfig, parseMinerLocator, parseMinersEnv, resolveMiner } from "../src/config.js";

describe("parseMinerLocator", () => {
  it("parses name@host with default http port 80", () => {
    expect(parseMinerLocator("gamma@192.168.1.50")).toEqual({
      name: "gamma",
      host: "192.168.1.50",
      port: 80,
      protocol: "http",
      baseUrl: "http://192.168.1.50",
    });
  });

  it("parses host-only locators and https URLs with ports", () => {
    expect(parseMinerLocator("bitaxe.local")).toMatchObject({
      name: "bitaxe.local",
      host: "bitaxe.local",
      baseUrl: "http://bitaxe.local",
    });
    expect(parseMinerLocator("lab@https://miner.example:8443")).toMatchObject({
      name: "lab",
      host: "miner.example",
      port: 8443,
      protocol: "https",
      baseUrl: "https://miner.example:8443",
    });
  });

  it("rejects locators that include a path", () => {
    expect(() => parseMinerLocator("http://192.168.1.50/api/system/info")).toThrow(/path/);
  });
});

describe("loadConfig", () => {
  it("merges MINERS env with a config file, env winning on name clashes", () => {
    const dir = mkdtempSync(join(tmpdir(), "axeos-mcp-"));
    const path = join(dir, "miners.json");
    writeFileSync(
      path,
      JSON.stringify({
        miners: [
          { name: "gamma", host: "192.168.1.50" },
          { name: "spare", host: "192.168.1.60" },
        ],
        ckpool: { url: "https://solo.ckpool.org", user: "bc1qfile" },
      }),
    );

    const config = loadConfig({
      AXEOS_MCP_CONFIG: path,
      MINERS: "gamma@192.168.1.51",
      CKPOOL_USER: "bc1qenv",
      AXEOS_MCP_ALLOW_WRITE: "1",
      AXEOS_MCP_TIMEOUT_MS: "5000",
    });

    expect(config.allowWrite).toBe(true);
    expect(config.timeoutMs).toBe(5000);
    expect(config.miners.map((m) => `${m.name}@${m.host}`).sort()).toEqual([
      "gamma@192.168.1.51",
      "spare@192.168.1.60",
    ]);
    expect(config.ckpool.user).toBe("bc1qenv");
    expect(config.ckpool.url).toBe("https://solo.ckpool.org");
  });

  it("parses a comma-separated MINERS list", () => {
    const miners = parseMinersEnv("gamma@192.168.1.50, nerdqaxe@192.168.1.51");
    expect(miners.map((m) => m.name)).toEqual(["gamma", "nerdqaxe"]);
  });
});

describe("resolveMiner", () => {
  it("picks the only configured miner when no name is given", () => {
    const config = loadConfig({ MINERS: "gamma@192.168.1.50" });
    expect(resolveMiner(config).name).toBe("gamma");
  });

  it("requires an explicit name when several miners are configured", () => {
    const config = loadConfig({ MINERS: "a@192.168.1.50,b@192.168.1.51" });
    expect(() => resolveMiner(config)).toThrow(/Multiple miners/);
    expect(resolveMiner(config, "b").host).toBe("192.168.1.51");
  });
});
